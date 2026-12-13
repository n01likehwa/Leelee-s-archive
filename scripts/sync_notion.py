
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

def get_blocks(block_id):
    results = []
    next_cursor = None

    while True:
        params = {"page_size": 100}
        if next_cursor:
            params["start_cursor"] = next_cursor

        response = requests.get(
            f"https://api.notion.com/v1/blocks/{block_id}/children",
            headers=HEADERS,
            params=params,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()

        results.extend(data.get("results", []))
        next_cursor = data.get("next_cursor")

        if not next_cursor:
            break

    return results

def get_database(database_id):
    response = requests.get(
        f"https://api.notion.com/v1/databases/{database_id}",
        headers=HEADERS,
        timeout=30,
    )
    response.raise_for_status()
    return response.json()

def inspect_block(block):
    block_type = block.get("type")
    content = block.get(block_type, {})

    item = {
        "id": block.get("id"),
        "type": block_type,
        "has_children": block.get("has_children", False),
    }

    if "title" in content:
        item["title"] = content["title"]

    if "rich_text" in content:
        item["text"] = "".join(
            part.get("plain_text", "")
            for part in content["rich_text"]
        )

    if block_type == "child_page":
        item["title"] = content.get("title", "")

    if block_type == "child_database":
        database = get_database(block["id"])
        item["database"] = {
            "id": database.get("id"),
            "title": "".join(
                part.get("plain_text", "")
                for part in database.get("title", [])
            ),
            "properties": database.get("properties", {}),
        }

    if block_type == "child_page":
        item["children"] = [
            inspect_block(child)
            for child in get_blocks(block["id"])
        ]

    return item

print("Reading Notion Masterlist...")

structure = {
    "masterlist_id": MASTERLIST_ID,
    "blocks": [
        inspect_block(block)
        for block in get_blocks(MASTERLIST_ID)
    ],
}

output = Path("data/notion_structure.json")
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(
    json.dumps(structure, indent=2, ensure_ascii=False),
    encoding="utf-8",
)

print(f"Inspection saved to {output}")
