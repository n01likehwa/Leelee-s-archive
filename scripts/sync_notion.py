
import os
import json
import requests
from pathlib import Path

TOKEN = os.environ["NOTION_TOKEN"]
MASTERLIST_ID = "35822f6c4dbf801586a7dcaffaa8d909"

HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json",
}


def notion_get(endpoint, params=None):
    response = requests.get(
        f"https://api.notion.com/v1/{endpoint}",
        headers=HEADERS,
        params=params,
        timeout=30,
    )

    if not response.ok:
        raise RuntimeError(
            f"Notion API error {response.status_code}: {response.text}"
        )

    return response.json()


def notion_post(endpoint, body=None):
    response = requests.post(
        f"https://api.notion.com/v1/{endpoint}",
        headers=HEADERS,
        json=body or {},
        timeout=30,
    )

    if not response.ok:
        raise RuntimeError(
            f"Notion API error {response.status_code}: {response.text}"
        )

    return response.json()


def get_all(endpoint, params=None):
    results = []
    params = dict(params or {})
    params["page_size"] = 100

    while True:
        data = notion_get(endpoint, params)
        results.extend(data.get("results", []))

        cursor = data.get("next_cursor")

        if not cursor:
            break

        params["start_cursor"] = cursor

    return results


def query_database(database_id):
    results = []
    body = {"page_size": 100}

    while True:
        data = notion_post(
            f"databases/{database_id}/query",
            body,
        )

        results.extend(data.get("results", []))

        cursor = data.get("next_cursor")

        if not cursor:
            break

        body["start_cursor"] = cursor

    return results


def plain_text(rich_text):
    return "".join(
        item.get("plain_text", "")
        for item in rich_text or []
    )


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
    return [
        inspect_block(block)
        for block in get_all(f"blocks/{page_id}/children")
    ]


def inspect_database(database_id):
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

    return {
        "title": plain_text(database.get("title", [])),
        "properties": database.get("properties", {}),
        "entries": inspected_entries,
    }


def inspect_block(block):
    block_type = block.get("type")
    content = block.get(block_type, {})

    result = {
        "id": block.get("id"),
        "type": block_type,
        "has_children": block.get("has_children", False),
    }

    if "rich_text" in content:
        result["text"] = plain_text(content["rich_text"])

    if block_type in (
        "heading_1",
        "heading_2",
        "heading_3",
    ):
        result["text"] = plain_text(
            content.get("rich_text", [])
        )

    if block_type == "child_page":
        result["title"] = content.get("title", "")
        result["children"] = inspect_page(block["id"])

    if block_type == "child_database":
        result["database"] = inspect_database(block["id"])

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
