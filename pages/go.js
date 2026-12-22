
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
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function safeUrl(url) {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      return ["https:", "http:", "mailto:"].includes(parsed.protocol)
        ? parsed.href
        : "";
    } catch {
      return "";
    }
  }

  function renderRichText(items = []) {
    return items.map(item => {
      let text = escapeHtml(item.plain_text || item.text?.content || "");
      const annotations = item.annotations || {};

      if (annotations.bold) text = `<strong>${text}</strong>`;
      if (annotations.italic) text = `<em>${text}</em>`;
      if (annotations.strikethrough) text = `<s>${text}</s>`;
      if (annotations.underline) text = `<u>${text}</u>`;
      if (annotations.code) text = `<code>${text}</code>`;

      const url = safeUrl(item.href || item.text?.link?.url);

      if (url) {
        text = `<a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
      }

      return text;
    }).join("");
  }

  function propertyText(property) {
    if (!property) return "";

    const type = property.type;
    const value = property[type];

    if (type === "title" || type === "rich_text") {
      return renderRichText(value || []);
    }

    if (type === "select" || type === "status") {
      return escapeHtml(value?.name || "");
    }

    if (type === "number") {
      return value == null ? "" : escapeHtml(value);
    }

    if (type === "checkbox") {
      return value ? "Yes" : "No";
    }

    if (type === "date") {
      return escapeHtml(value?.start || "");
    }

    if (type === "url" || type === "email" || type === "phone_number") {
      const url = safeUrl(type === "email" ? `mailto:${value}` : value);
      return url
        ? `<a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`
        : escapeHtml(value || "");
    }

    return "";
  }

  function renderDatabase(database) {
    const entries = database.entries || [];
    const propertyNames = Object.keys(database.properties || {});

    if (!entries.length) {
      return '<p class="go-detail-muted">No entries.</p>';
    }

    const headers = propertyNames
      .map(name => `<th>${escapeHtml(name)}</th>`)
      .join("");

    const rows = entries.map(entry => {
      const cells = propertyNames.map(name => {
        const value = propertyText(entry.properties?.[name]) ||
          (name === "GO" ? escapeHtml(entry.title || "") : "");

        return `<td>${value}</td>`;
      }).join("");

      return `<tr>${cells}</tr>`;
    }).join("");

    return `
      <div class="go-table-wrap" tabindex="0" role="region" aria-label="Scrollable table">
        <table class="go-joiner-table">
          <thead><tr>${headers}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderTable(block) {
    const rows = block.children || [];

    if (!rows.length) return "";

    const renderedRows = rows.map(row => {
      const cells = (row.cells || []).map(cell => {
        const content = Array.isArray(cell)
          ? renderRichText(cell)
          : escapeHtml(cell || "");

        return `<td>${content}</td>`;
      }).join("");

      return `<tr>${cells}</tr>`;
    }).join("");

    return `
      <div class="go-table-wrap" tabindex="0" role="region" aria-label="Scrollable table">
        <table class="go-joiner-table">
          <tbody>${renderedRows}</tbody>
        </table>
      </div>
    `;
  }

  function renderImage(block) {
    const url = safeUrl(block.url);

    if (!url) return "";

    const caption = block.caption
      ? `<p class="go-detail-image-caption">${escapeHtml(block.caption)}</p>`
      : "";

    return `
      <figure>
        <img class="go-detail-image"
          src="${escapeHtml(url)}"
          alt="${escapeHtml(block.caption || "Notion image")}"
          loading="lazy">
        ${caption}
      </figure>
    `;
  }

  function renderBlocks(blocks = []) {
    return blocks.map(block => {
      const type = block.type;
      const text = renderRichText(block.rich_text || []);

      const fallbackText = text || escapeHtml(block.text || "");

      if (type === "divider") {
        return '<hr class="go-divider">';
      }

      if (type === "heading_1") {
        return `<h2 class="go-content-heading">${fallbackText}</h2>`;
      }

      if (type === "heading_2") {
        return `<h3 class="go-content-subheading">${fallbackText}</h3>`;
      }

      if (type === "heading_3" || type === "heading_4") {
        return `<h4 class="go-content-small-heading">${fallbackText}</h4>`;
      }

      if (type === "paragraph") {
        return fallbackText
          ? `<p class="go-content-paragraph">${fallbackText.replace(/\n/g, "<br>")}</p>`
          : '<div class="go-content-spacer"></div>';
      }

      if (type === "quote") {
        return `<blockquote class="go-content-quote">${fallbackText}${renderBlocks(block.children || [])}</blockquote>`;
      }

      if (type === "callout") {
        return `<div class="go-content-callout">${fallbackText}${renderBlocks(block.children || [])}</div>`;
      }

      if (type === "bulleted_list_item") {
        return `<p class="go-content-list-item">• ${fallbackText}</p>`;
      }

      if (type === "numbered_list_item") {
        return `<p class="go-content-list-item">${fallbackText}</p>`;
      }

      if (type === "child_database" && block.database) {
        return renderDatabase(block.database);
      }

      if (type === "child_page") {
        return `<section class="go-nested-page"><h3>${escapeHtml(block.title || "Page")}</h3>${renderBlocks(block.children || [])}</section>`;
      }

      if (type === "table") {
        return renderTable(block);
      }

      if (type === "image" || type === "file" || type === "pdf") {
        return renderImage(block);
      }

      if (type === "bookmark" || type === "embed" || type === "link_preview") {
        const url = safeUrl(block.url);

        return url
          ? `<p class="go-content-paragraph"><a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(block.title || url)}</a></p>`
          : "";
      }

      if (block.children?.length) {
        return renderBlocks(block.children);
      }

      return fallbackText
        ? `<p class="go-content-paragraph">${fallbackText}</p>`
        : "";
    }).join("");
  }

  function sectionPriority(block) {
    const text = [
      block.text || "",
      ...(block.rich_text || []).map(item => item.plain_text || "")
    ].join(" ").toLowerCase();

    if (text.includes("joiner")) return 1;
    if (text.includes("claim")) return 2;
    if (text.includes("initial")) return 3;

    return 99;
  }

  function orderSections(blocks) {
    const sections = [];
    let current = [];

    blocks.forEach(block => {
      const isHeading = [
        "heading_1",
        "heading_2",
        "heading_3"
      ].includes(block.type);

      if (isHeading && current.length) {
        sections.push(current);
        current = [];
      }

      current.push(block);
    });

    if (current.length) sections.push(current);

    return sections
      .map((section, index) => ({
        section,
        index,
        priority: sectionPriority(section[0])
      }))
      .sort((a, b) => a.priority - b.priority || a.index - b.index)
      .flatMap(item => item.section);
  }

  fetch(DATA_URL)
    .then(response => {
      if (!response.ok) {
        throw new Error("Could not load the Notion data.");
      }

      return response.json();
    })
    .then(data => {
      const blocks = data.blocks || [];
      let match = null;
      let category = "";

      for (const block of blocks) {
        if (block.type !== "child_database" || !block.database) continue;

        const found = (block.database.entries || [])
          .find(entry => entry.id === entryId);

        if (found) {
          match = found;
          category = block.database.title;
          break;
        }
      }

      if (!match) {
        throw new Error("This GO could not be found.");
      }

      const title = match.title && match.title !== "Untitled "
        ? match.title.trim()
        : "Untitled GO";

      document.title = `${title} | Leelee's Archive`;
      titleElement.textContent = title;
      categoryElement.textContent = CATEGORY_LABELS[category] || category;

      const status = propertyText(match.properties?.Status);
      const note = propertyText(match.properties?.Note);

      let html = "";

      if (status) {
        html += `<p class="go-detail-status"><strong>Status:</strong> ${status}</p>`;
      }

      if (note) {
        html += `<p class="go-detail-note">${note}</p>`;
      }

      if (!match.accessible) {
        html += '<p class="go-detail-muted">The detailed Notion page is not currently shared with the website integration.</p>';
      } else {
        html += renderBlocks(orderSections(match.content || []));
      }

      contentElement.innerHTML = html ||
        '<p class="go-detail-muted">No additional details have been added yet.</p>';
    })
    .catch(error => {
      console.error(error);
      titleElement.textContent = "Group order not found";
      categoryElement.textContent = "";

      contentElement.innerHTML =
        '<p class="go-detail-muted">This GO could not be loaded. Please return to the masterlist and try again.</p>';
    });
})();
