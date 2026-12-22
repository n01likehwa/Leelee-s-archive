
import os
import json
import time
import requests
from pathlib import Path

TOKEN = os.environ["NOTION_TOKEN"]
MASTERLIST_ID = "35822f6c4dbf801586a7dcaffaa8d909"

HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json",
}

MIN_REQUEST_INTERVAL = 0.4
MAX_RETRIES = 6
_last_request_time = 0.0

GET_CACHE = {}
ALL_RESULTS_CACHE = {}
PAGE_CONTENT_CACHE = {}
DATABASE_CACHE = {}
DATABASE_QUERY_CACHE = {}


def request_notion(method, endpoint, params=None, body=None):
    global _last_request_time

    url = f"https://api.notion.com/v1/{endpoint}"

    for attempt in range(MAX_RETRIES + 1):
        elapsed = time.monotonic() - _last_request_time

        if elapsed < MIN_REQUEST_INTERVAL:
            time.sleep(MIN_REQUEST_INTERVAL - elapsed)

        response = requests.request(
            method,
            url,
            headers=HEADERS,
            params=params,
            json=body if method == "POST" else None,
            timeout=60,
        )

        _last_request_time = time.monotonic()

        if response.status_code == 429:
            try:
                error_data = response.json()
                retry_after = error_data.get(
                    "additional_data", {}
                ).get("retry_after")
            except ValueError:
                retry_after = None

            if retry_after is None:
                retry_after = response.headers.get("Retry-After", "5")

            try:
                wait_seconds = max(float(retry_after), 1.0)
            except (TypeError, ValueError):
                wait_seconds = 5.0

            if attempt >= MAX_RETRIES:
                raise RuntimeError(
                    "Notion kept rate-limiting the request: "
                    + response.text
                )

            print(f"Rate limited. Waiting {wait_seconds:g} seconds...")
            time.sleep(wait_seconds)
            continue

        if response.status_code in (500, 502, 503, 504):
            if attempt >= MAX_RETRIES:
                raise RuntimeError(
                    f"Notion API error {response.status_code}: "
                    f"{response.text}"
                )

            wait_seconds = min(2 ** attempt, 30)
            print(f"Server error. Retrying in {wait_seconds} seconds...")
            time.sleep(wait_seconds)
            continue

        if not response.ok:
            raise RuntimeError(
                f"Notion API error {response.status_code}: "
                f"{response.text}"
            )

        return response.json()

    raise RuntimeError("Notion request failed after all retries.")


def notion_get(endpoint, params=None):
    cache_key = (endpoint, json.dumps(params or {}, sort_keys=True))

    if endpoint.startswith(("pages/", "databases/")):
        if cache_key in GET_CACHE:
            return GET_CACHE[cache_key]

    data = request_notion("GET", endpoint, params=params)

    if endpoint.startswith(("pages/", "databases/")):
        GET_CACHE[cache_key] = data

    return data


def notion_post(endpoint, body=None):
    return request_notion("POST", endpoint, body=body or {})


def get_all(endpoint, params=None):
    cache_key = (endpoint, json.dumps(params or {}, sort_keys=True))

    if cache_key in ALL_RESULTS_CACHE:
        return ALL_RESULTS_CACHE[cache_key]

    results = []
    request_params = dict(params or {})
    request_params["page_size"] = 100

    while True:
        data = notion_get(endpoint, request_params)
        results.extend(data.get("results", []))

        cursor = data.get("next_cursor")

        if not cursor:
            break

        request_params["start_cursor"] = cursor

    ALL_RESULTS_CACHE[cache_key] = results
    return results


def query_database(database_id):
    if database_id in DATABASE_QUERY_CACHE:
        return DATABASE_QUERY_CACHE[database_id]

    results = []
    body = {"page_size": 100}

    while True:
        data = notion_post(f"databases/{database_id}/query", body)
        results.extend(data.get("results", []))

        cursor = data.get("next_cursor")

        if not cursor:
            break

        body["start_cursor"] = cursor

    DATABASE_QUERY_CACHE[database_id] = results
    return results


def plain_text(rich_text):
    return "".join(
        item.get("plain_text", "")
        for item in rich_text or []
    )


def serialize_rich_text(rich_text):
    result = []

    for item in rich_text or []:
        result.append({
            "plain_text": item.get("plain_text", ""),
            "href": item.get("href"),
            "annotations": item.get("annotations", {}),
            "type": item.get("type"),
        })

    return result


def get_page_title(page):
    for prop in page.get("properties", {}).values():
        if prop.get("type") == "title":
            return plain_text(prop.get("title", []))

    return ""


def get_go_page_id(entry):
    go_property = entry.get("properties", {}).get("GO", {})

    for item in go_property.get("title", []):
        if item.get("type") == "mention":
            mention = item.get("mention", {})

            if mention.get("type") == "page":
                return mention.get("page", {}).get("id")

    return None


def inspect_page(page_id):
    if page_id in PAGE_CONTENT_CACHE:
        return PAGE_CONTENT_CACHE[page_id]

    content = [
        inspect_block(block)
        for block in get_all(f"blocks/{page_id}/children")
    ]

    PAGE_CONTENT_CACHE[page_id] = content
    return content


def inspect_database(database_id):
    if database_id in DATABASE_CACHE:
        return DATABASE_CACHE[database_id]

    database = notion_get(f"databases/{database_id}")
    entries = query_database(database_id)

    inspected_entries = []

    for entry in entries:
        go_page_id = get_go_page_id(entry)

        if go_page_id:
            fallback_title = plain_text(
                entry.get("properties", {})
                .get("GO", {})
                .get("title", [])
            )

            try:
                go_page = notion_get(f"pages/{go_page_id}")

                title = (
                    get_page_title(go_page)
                    or fallback_title
                    or "Untitled"
                )

                content = inspect_page(go_page_id)
                accessible = True

            except RuntimeError as error:
                if "404" not in str(error):
                    raise

                title = fallback_title or "Untitled"
                content = []
                accessible = False

        else:
            title = get_page_title(entry) or "Untitled"
            content = inspect_page(entry["id"])
            accessible = True

        inspected_entries.append({
            "id": entry["id"],
            "go_page_id": go_page_id,
            "title": title,
            "accessible": accessible,
            "properties": entry.get("properties", {}),
            "content": content,
        })

        status = "accessible" if accessible else "not shared"
        print(f"  {title}: {status}")

    result = {
        "title": plain_text(database.get("title", [])),
        "properties": database.get("properties", {}),
        "entries": inspected_entries,
    }

    DATABASE_CACHE[database_id] = result
    return result


def inspect_file(content):
    file_data = (
        content.get("file")
        or content.get("external")
        or {}
    )

    return {
        "url": file_data.get("url"),
        "expiry_time": file_data.get("expiry_time"),
        "name": content.get("name"),
        "caption": plain_text(content.get("caption", [])),
    }


def inspect_block(block):
    block_type = block.get("type")
    content = block.get(block_type, {})

    result = {
        "id": block.get("id"),
        "type": block_type,
        "has_children": block.get("has_children", False),
    }

    # Rich text and formatting
    if "rich_text" in content:
        result["text"] = plain_text(content["rich_text"])
        result["rich_text"] = serialize_rich_text(
            content["rich_text"]
        )

    # Headings
    if block_type in ("heading_1", "heading_2", "heading_3"):
        result["text"] = plain_text(content.get("rich_text", []))

    # Tables
    if block_type == "table":
        result["table_width"] = content.get("table_width", 0)
        result["has_column_header"] = content.get(
            "has_column_header", False
        )
        result["has_row_header"] = content.get(
            "has_row_header", False
        )

    if block_type == "table_row":
        result["cells"] = [
            {
                "text": plain_text(cell),
                "rich_text": serialize_rich_text(cell),
            }
            for cell in content.get("cells", [])
        ]

    # Images
    if block_type == "image":
        result.update(inspect_file(content))

    # Files and media
    if block_type in ("file", "pdf", "audio", "video"):
        result.update(inspect_file(content))

    # Links and embeds
    if block_type in ("bookmark", "embed", "link_preview"):
        result["url"] = content.get("url")

    # Child pages
    if block_type == "child_page":
        result["title"] = content.get("title", "")
        result["children"] = inspect_page(block["id"])

    # Child databases
    if block_type == "child_database":
        result["database"] = inspect_database(block["id"])

    # Equations
    if block_type == "equation":
        result["expression"] = content.get("expression", "")

    # Code blocks
    if block_type == "code":
        result["text"] = plain_text(content.get("rich_text", []))
        result["language"] = content.get("language", "")

    # Recursively inspect nested content
    if block.get("has_children") and block_type not in (
        "child_page",
        "child_database",
    ):
        result["children"] = inspect_page(block["id"])

    return result


print("Connecting to Notion...")
print("Reading Masterlist and linked GO pages...")

structure = {
    "masterlist_id": MASTERLIST_ID,
    "blocks": inspect_page(MASTERLIST_ID),
}

output = Path("data/notion_structure.json")
output.parent.mkdir(parents=True, exist_ok=True)

output.write_text(
    json.dumps(structure, indent=2, ensure_ascii=False),
    encoding="utf-8",
)

print("Masterlist inspection completed!")
print(f"Saved to {output}")
