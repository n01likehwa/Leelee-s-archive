(() => {
  const DATA_URL = "../data/notion_structure.json";
  const params = new URLSearchParams(window.location.search);
  const entryId = params.get("id");
  const titleElement = document.getElementById("go-title");
  const categoryElement = document.getElementById("go-category");
  const contentElement = document.getElementById("go-detail-content");

  const CATEGORY_LABELS = {
    GH6: "GH6",
    Ongoing: "Misc ongoing",
    Kaddy: "Kaddy batches",
    Done: "Finished"
  };

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function propertyText(property) {
    if (!property) return "";
    const type = property.type;
    const value = property[type];
    if (type === "title" || type === "rich_text") {
      return (value || []).map(item => item.plain_text || item.text?.content || "").join("");
    }
    if (type === "select" || type === "status") return value?.name || "";
    if (type === "number") return value == null ? "" : String(value);
    if (type === "checkbox") return value ? "Yes" : "No";
    if (type === "date") return value?.start || "";
    if (type === "url" || type === "email" || type === "phone_number") return value || "";
    return "";
  }

  function renderDatabase(database) {
    const entries = database.entries || [];
    const propertyNames = Object.keys(database.properties || {});
    if (!entries.length) return '<p class="go-detail-muted">No entries.</p>';

    const headers = propertyNames.map(name => `<th>${escapeHtml(name)}</th>`).join("");
    const rows = entries.map(entry => {
      const cells = propertyNames.map(name => {
        const value = propertyText(entry.properties?.[name]) || (name === "GO" ? entry.title : "");
        return `<td>${escapeHtml(value)}</td>`;
      }).join("");
      return `<tr>${cells}</tr>`;
    }).join("");

    return `
      <div class="go-table-wrap">
        <table class="go-joiner-table">
          <thead><tr>${headers}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderBlocks(blocks = []) {
    return blocks.map(block => {
      const type = block.type;
      const text = escapeHtml(block.text || "");

      if (type === "divider") return '<hr class="go-divider">';
      if (type === "heading_1") return `<h2 class="go-content-heading">${text}</h2>`;
      if (type === "heading_2") return `<h3 class="go-content-subheading">${text}</h3>`;
      if (type === "heading_3" || type === "heading_4") return `<h4 class="go-content-small-heading">${text}</h4>`;
      if (type === "paragraph") return text ? `<p class="go-content-paragraph">${text.replace(/\n/g, "<br>")}</p>` : '<div class="go-content-spacer"></div>';
      if (type === "quote") return `<blockquote class="go-content-quote">${text}${renderBlocks(block.children || [])}</blockquote>`;
      if (type === "callout") return `<div class="go-content-callout">${text}${renderBlocks(block.children || [])}</div>`;
      if (type === "bulleted_list_item") return `<p class="go-content-list-item">• ${text}</p>`;
      if (type === "numbered_list_item") return `<p class="go-content-list-item">${text}</p>`;
      if (type === "child_database" && block.database) return renderDatabase(block.database);
      if (type === "child_page") return `<section class="go-nested-page"><h3>${escapeHtml(block.title || "Page")}</h3>${renderBlocks(block.children || [])}</section>`;
      if (type === "image") return '<p class="go-detail-muted">[Image]</p>';
      if (type === "bookmark" || type === "embed") return "";
      if (block.children?.length) return renderBlocks(block.children);
      return text ? `<p class="go-content-paragraph">${text}</p>` : "";
    }).join("");
  }

  fetch(DATA_URL)
    .then(response => {
      if (!response.ok) throw new Error("Could not load the Notion data.");
      return response.json();
    })
    .then(data => {
      const blocks = data.blocks || [];
      let match = null;
      let category = "";

      for (const block of blocks) {
        if (block.type !== "child_database" || !block.database) continue;
        const found = (block.database.entries || []).find(entry => entry.id === entryId);
        if (found) {
          match = found;
          category = block.database.title;
          break;
        }
      }

      if (!match) throw new Error("This GO could not be found.");

      const title = match.title && match.title !== "Untitled "
        ? match.title.trim()
        : "Untitled GO";

      document.title = `${title} | Leelee's Archive`;
      titleElement.textContent = title;
      categoryElement.textContent = CATEGORY_LABELS[category] || category;

      const status = propertyText(match.properties?.Status);
      const note = propertyText(match.properties?.Note);

      let html = "";
      if (status) html += `<p class="go-detail-status"><strong>Status:</strong> ${escapeHtml(status)}</p>`;
      if (note) html += `<p class="go-detail-note">${escapeHtml(note)}</p>`;

      if (!match.accessible) {
        html += '<p class="go-detail-muted">The detailed Notion page is not currently shared with the website integration.</p>';
      } else {
        html += renderBlocks(match.content || []);
      }

      contentElement.innerHTML = html || '<p class="go-detail-muted">No additional details have been added yet.</p>';
    })
    .catch(error => {
      console.error(error);
      titleElement.textContent = "Group order not found";
      categoryElement.textContent = "";
      contentElement.innerHTML = '<p class="go-detail-muted">This GO could not be loaded. Please return to the masterlist and try again.</p>';
    });
})();
