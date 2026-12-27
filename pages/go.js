
(() => {
  "use strict";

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

  // GENERAL HELPERS

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function safeUrl(value) {
    if (!value) return "";

    try {
      const url = new URL(value, window.location.href);

      return ["https:", "http:", "mailto:"].includes(url.protocol)
        ? url.href
        : "";
    } catch {
      return "";
    }
  }

  function richTextPlain(items = []) {
    return items.map(item =>
      item?.plain_text || item?.text?.content || ""
    ).join("");
  }

  function blockPlainText(block) {
    if (!block) return "";

    if (block.text) return String(block.text);

    return richTextPlain(block.rich_text || []);
  }

  function renderRichText(items = []) {
    return items.map(item => {
      let value = escapeHtml(
        item?.plain_text || item?.text?.content || ""
      );
      const annotations = item?.annotations || {};

      if (annotations.bold) value = `<strong>${value}</strong>`;
      if (annotations.italic) value = `<em>${value}</em>`;
      if (annotations.strikethrough) value = `<s>${value}</s>`;
      if (annotations.underline) value = `<u>${value}</u>`;
      if (annotations.code) value = `<code>${value}</code>`;

      const url = safeUrl(item?.href || item?.text?.link?.url);

      if (url) {
        value = `<a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${value}</a>`;
      }

      return value;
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

    if (type === "multi_select") {
      return (value || [])
        .map(item => escapeHtml(item.name))
        .join(", ");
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
      const url = safeUrl(
        type === "email" ? `mailto:${value}` : value
      );

      return url
        ? `<a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`
        : escapeHtml(value || "");
    }

    return "";
  }

  // DATABASE COLUMN ORDERING

  function getColumnInfo(name) {
    return classifySection([
      { type: "heading_1", text: name }
    ]);
  }

  function getDatabaseColumnOrder(propertyNames) {
    const columns = propertyNames.map((name, index) => ({
      name,
      index,
      info: getColumnInfo(name)
    }));

    const individualShipping = columns.filter(column =>
      column.info.kind === "individual-payment" &&
      ["ems", "cust", "doms"].some(component =>
        column.info.components.includes(component)
      )
    );

    const shippingOrder = {
      ems: 0,
      cust: 1,
      doms: 2
    };

    const firstShippingRank = individualShipping.length
      ? Math.min(...individualShipping.map(column => {
          const component = column.info.components.find(item =>
            Object.prototype.hasOwnProperty.call(shippingOrder, item)
          );
          return shippingOrder[component];
        }))
      : 0;

    function getRank(column) {
      const info = column.info;

      if (info.kind === "joiner") return 0;
      if (info.kind === "claims") return 1;

      if (
        info.kind === "individual-payment" &&
        info.components.includes("initials")
      ) {
        return 2;
      }

      if (info.kind === "claims-count") return 3;

      if (info.kind === "individual-payment") {
        const shippingComponent = info.components.find(component =>
          Object.prototype.hasOwnProperty.call(shippingOrder, component)
        );

        if (shippingComponent) {
          return 4 + shippingOrder[shippingComponent];
        }

        if (info.components.includes("fees")) {
          return 4 + firstShippingRank + 0.5;
        }

        return 7;
      }

      if (info.kind === "combined-payment") return 8;
      if (info.kind === "paid") return 9;
      if (info.kind === "custom") return 10;
      if (info.kind === "note") return 11;

      return 10;
    }

    function getCombinedKey(column) {
      const order = {
        initials: 0,
        ems: 1,
        cust: 2,
        doms: 3,
        fees: 4
      };

      return column.info.components
        .map(component => order[component] ?? 99)
        .sort((a, b) => a - b);
    }

    return columns.sort((a, b) => {
      const rankDifference = getRank(a) - getRank(b);

      if (rankDifference) return rankDifference;

      if (
        a.info.kind === "combined-payment" &&
        b.info.kind === "combined-payment"
      ) {
        const aKey = getCombinedKey(a);
        const bKey = getCombinedKey(b);

        for (let i = 0; i < Math.max(aKey.length, bKey.length); i++) {
          const difference = (aKey[i] ?? 99) - (bKey[i] ?? 99);
          if (difference) return difference;
        }

        if (a.info.isTotal !== b.info.isTotal) {
          return a.info.isTotal ? 1 : -1;
        }
      }

      return a.index - b.index;
    }).map(column => column.name);
  }

  // DATABASES AND TABLES

  function renderDatabase(database) {
    const entries = database?.entries || [];
    const originalNames = Object.keys(database?.properties || {});

    if (!originalNames.length) {
      return '<p class="go-detail-muted">No database columns found.</p>';
    }

    if (!entries.length) {
      return '<p class="go-detail-muted">No entries.</p>';
    }

    const propertyNames = getDatabaseColumnOrder(originalNames);

    // Find the joiner column.
    const joinerColumn = originalNames.find(name =>
      getColumnInfo(name).kind === "joiner"
    );

    // Get plain text for sorting.
    function getJoinerName(entry) {
      const property = joinerColumn
        ? entry.properties?.[joinerColumn]
        : null;

      if (property) {
        const type = property.type;
        const value = property[type];

        if (type === "title" || type === "rich_text") {
          return richTextPlain(value || []).trim();
        }

        if (type === "select" || type === "status") {
          return String(value?.name || "").trim();
        }

        if (type === "multi_select") {
          return (value || [])
            .map(item => item.name || "")
            .join(", ")
            .trim();
        }

        if (type === "number") {
          return String(value ?? "").trim();
        }
      }

      return String(entry.title || "").trim();
    }

    // Sort complete entries so every row stays together.
    const sortedEntries = [...entries].sort((a, b) => {
      const nameA = getJoinerName(a);
      const nameB = getJoinerName(b);

      const aIsGom = /^gom$/i.test(nameA);
      const bIsGom = /^gom$/i.test(nameB);

      if (aIsGom !== bIsGom) {
        return aIsGom ? -1 : 1;
      }

      return nameA.localeCompare(nameB, undefined, {
        sensitivity: "base",
        numeric: true
      });
    });

    const headers = propertyNames
      .map(name => `<th>${escapeHtml(name)}</th>`)
      .join("");

    const rows = sortedEntries.map(entry => {
      const cells = propertyNames.map(name => {
        const value =
          propertyText(entry.properties?.[name]) ||
          (name === "GO" || name === "Joiner"
            ? escapeHtml(entry.title || "")
            : "");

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

  // MEDIA

  function renderImage(block) {
    const url = safeUrl(block.url);

    if (!url) return "";

    const caption = block.caption
      ? `<figcaption class="go-detail-image-caption">${escapeHtml(block.caption)}</figcaption>`
      : "";

    return `
      <figure>
        <img
          class="go-detail-image"
          src="${escapeHtml(url)}"
          alt="${escapeHtml(block.caption || "Notion attachment")}"
          loading="lazy"
        >
        ${caption}
      </figure>
    `;
  }

  // BLOCK RENDERING

  function renderBlocks(blocks = []) {
    return blocks.map(block => {
      const type = block.type;
      const rich = renderRichText(block.rich_text || []);
      const plain = escapeHtml(blockPlainText(block));
      const body = rich || plain;
      const children = block.children || [];

      if (type === "divider") {
        return '<hr class="go-divider">';
      }

      if (type === "heading_1") {
        return `<h2 class="go-content-heading">${body}</h2>`;
      }

      if (type === "heading_2") {
        return `<h3 class="go-content-subheading">${body}</h3>`;
      }

      if (type === "heading_3" || type === "heading_4") {
        return `<h4 class="go-content-small-heading">${body}</h4>`;
      }

      if (type === "paragraph") {
        return body
          ? `<p class="go-content-paragraph">${body.replace(/\n/g, "<br>")}</p>`
          : '<div class="go-content-spacer"></div>';
      }

      if (type === "quote") {
        return `<blockquote class="go-content-quote">${body}${renderBlocks(children)}</blockquote>`;
      }

      if (type === "toggle") {
        return `
          <section class="go-content-toggle">
            <h3 class="go-content-subheading">${body}</h3>
            ${renderBlocks(children)}
          </section>
        `;
      }

      if (type === "callout") {
        return `<div class="go-content-callout">${body}${renderBlocks(children)}</div>`;
      }

      if (type === "bulleted_list_item") {
        return `<p class="go-content-list-item">• ${body}</p>`;
      }

      if (type === "numbered_list_item") {
        return `<p class="go-content-list-item">${body}</p>`;
      }

      if (type === "child_database" && block.database) {
        return renderDatabase(block.database);
      }

      if (type === "child_page") {
        return `
          <section class="go-nested-page">
            <h3>${escapeHtml(block.title || "Page")}</h3>
            ${renderBlocks(children)}
          </section>
        `;
      }

      if (type === "table") {
        return renderTable(block);
      }

      if (["image", "file", "pdf"].includes(type)) {
        return renderImage(block);
      }

      if (["bookmark", "embed", "link_preview"].includes(type)) {
        const url = safeUrl(block.url);

        return url
          ? `<p class="go-content-paragraph"><a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(block.title || url)}</a></p>`
          : "";
      }

      if (type === "equation") {
        return `<p class="go-content-paragraph">${escapeHtml(block.expression || "")}</p>`;
      }

      if (children.length) {
        return renderBlocks(children);
      }

      return body
        ? `<p class="go-content-paragraph">${body}</p>`
        : "";
    }).join("");
  }

  // SECTION CLASSIFICATION

  const HEADING_TYPES = new Set([
    "heading_1",
    "heading_2",
    "heading_3",
    "heading_4"
  ]);

  function normalizeHeading(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/€/g, " euro ")
      .replace(/&/g, " and ")
      .replace(/[+\/\\]/g, " and ")
      .replace(/[()[\]{}.,:;_–—-]/g, " ")
      .replace(/[?!]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hasWord(text, words) {
    return words.some(word => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      return new RegExp(
        `(^|\\s)${escaped}(\\s|$)`,
        "i"
      ).test(text);
    });
  }

  function getSectionLabel(section) {
    const firstMeaningful = section.find(block =>
      HEADING_TYPES.has(block.type) ||
      block.type === "toggle" ||
      block.type === "child_database"
    );

    if (!firstMeaningful) return "";

    if (
      HEADING_TYPES.has(firstMeaningful.type) ||
      firstMeaningful.type === "toggle"
    ) {
      return blockPlainText(firstMeaningful);
    }

    if (firstMeaningful.type === "child_database") {
      const names = Object.keys(
        firstMeaningful.database?.properties || {}
      );

      if (names.some(name =>
        normalizeHeading(name) === "joiner"
      )) {
        return "Joiner";
      }

      return [
        firstMeaningful.database?.title || "",
        ...names
      ].join(" ");
    }

    return "";
  }

  function classifySection(section) {
    const label = normalizeHeading(getSectionLabel(section));

    const info = {
      label,
      kind: "custom",
      components: [],
      isTotal: false,
      index: 0
    };

    if (!label) return info;

    if (
      /\b(no|number)\s+of\s+claims\b/.test(label) ||
      /\bclaims\s+(count|total|tot)\b/.test(label) ||
      /\bclaims\s+number\b/.test(label) ||
      /\bclaim\s+count\b/.test(label)
    ) {
      info.kind = "claims-count";
      return info;
    }

    if (
      /^(note|notes|additional notes|extra notes)$/.test(label) ||
      /^notes?\s+and\s+/.test(label)
    ) {
      info.kind = "note";
      return info;
    }

    const definitions = [
      { key: "initials", aliases: ["initial", "initials"] },
      { key: "ems", aliases: ["ems"] },
      { key: "cust", aliases: ["cust", "custom", "customs"] },
      { key: "doms", aliases: ["doms", "domestic"] },
      { key: "fees", aliases: ["fee", "fees"] }
    ];

    for (const definition of definitions) {
      if (hasWord(label, definition.aliases)) {
        info.components.push(definition.key);
      }
    }

    if (info.components.length) {
      info.isTotal = hasWord(label, [
        "total",
        "tot",
        "sum",
        "overall"
      ]);

      info.kind = info.components.length === 1
        ? "individual-payment"
        : "combined-payment";

      return info;
    }

    if (
      hasWord(label, ["paid"]) ||
      /^(payment|payments|payment status|paid status|status|payment information|payment info)$/.test(label)
    ) {
      info.kind = "paid";
      return info;
    }

    if (hasWord(label, [
      "claim",
      "claims",
      "member",
      "members",
      "item",
      "items",
      "claimed",
      "selected"
    ])) {
      info.kind = "claims";
      return info;
    }

    if (hasWord(label, [
      "joiner",
      "joiners",
      "name",
      "names",
      "person",
      "people",
      "account",
      "accounts",
      "username",
      "usernames",
      "participant",
      "participants"
    ])) {
      info.kind = "joiner";
      return info;
    }

    return info;
  }

  // SECTION GROUPING AND ORDERING

  function isEmptySeparator(block) {
    return (
      block.type === "divider" ||
      (
        block.type === "paragraph" &&
        !blockPlainText(block).trim()
      )
    );
  }

  function orderSections(blocks = []) {
    if (!Array.isArray(blocks) || !blocks.length) {
      return blocks;
    }

    const sections = [];
    let current = [];

    blocks.forEach(block => {
      const startsHeading = HEADING_TYPES.has(block.type);

      const startsStandalone = (
        block.type === "toggle" ||
        block.type === "child_database"
      ) &&
      current.length > 0 &&
      current.every(isEmptySeparator);

      if (
        (startsHeading || startsStandalone) &&
        current.length
      ) {
        sections.push(current);
        current = [];
      }

      current.push(block);
    });

    if (current.length) {
      sections.push(current);
    }

    const classified = sections.map((section, index) => {
      const info = classifySection(section);
      info.index = index;

      return {
        section,
        info,
        index
      };
    });

    const preamble = [];
    const labelled = [];

    for (const item of classified) {
      if (!getSectionLabel(item.section)) {
        preamble.push(item);
      } else {
        labelled.push(item);
      }
    }

    const take = kind =>
      labelled.filter(item => item.info.kind === kind);

    const joiners = take("joiner");
    const claims = take("claims");

    const initials = take("individual-payment").filter(item =>
      item.info.components.includes("initials")
    );

    const claimsCounts = take("claims-count");

    const individualPayments = take("individual-payment").filter(item =>
      !item.info.components.includes("initials")
    );

    const shippingOrder = {
      ems: 1,
      cust: 2,
      doms: 3
    };

    function getShippingRank(item) {
      const ranks = item.info.components
        .filter(component =>
          Object.prototype.hasOwnProperty.call(
            shippingOrder,
            component
          )
        )
        .map(component => shippingOrder[component]);

      return ranks.length ? Math.min(...ranks) : 99;
    }

    const shippingPayments = individualPayments
      .filter(item => getShippingRank(item) !== 99)
      .sort((a, b) =>
        getShippingRank(a) - getShippingRank(b) ||
        a.index - b.index
      );

    const feeSections = individualPayments.filter(item =>
      item.info.components.includes("fees")
    );

    const otherIndividualPayments = individualPayments.filter(item =>
      !item.info.components.some(component =>
        ["ems", "cust", "doms", "fees"].includes(component)
      )
    );

    const orderedIndividualPayments = [];

    if (shippingPayments.length) {
      orderedIndividualPayments.push(shippingPayments[0]);
      orderedIndividualPayments.push(...feeSections);
      orderedIndividualPayments.push(...shippingPayments.slice(1));
    } else {
      orderedIndividualPayments.push(...feeSections);
    }

    orderedIndividualPayments.push(...otherIndividualPayments);

    const combinedOrder = {
      initials: 0,
      ems: 1,
      cust: 2,
      doms: 3,
      fees: 4
    };

    function getCombinedRanks(item) {
      return item.info.components
        .map(component => combinedOrder[component] ?? 99)
        .sort((a, b) => a - b);
    }

    const combinedPayments = take("combined-payment").sort((a, b) => {
      const aRanks = getCombinedRanks(a);
      const bRanks = getCombinedRanks(b);

      for (
        let i = 0;
        i < Math.max(aRanks.length, bRanks.length);
        i++
      ) {
        const difference =
          (aRanks[i] ?? 99) - (bRanks[i] ?? 99);

        if (difference) return difference;
      }

      if (a.info.isTotal !== b.info.isTotal) {
        return a.info.isTotal ? 1 : -1;
      }

      return a.index - b.index;
    });

    const paid = take("paid");

    const custom = take("custom").sort(
      (a, b) => a.index - b.index
    );

    const notes = take("note");

    const ordered = [
      ...preamble,
      ...joiners,
      ...claims,
      ...initials,
      ...claimsCounts,
      ...orderedIndividualPayments,
      ...combinedPayments,
      ...paid,
      ...custom,
      ...notes
    ];

    return ordered.flatMap(item => item.section);
  }

  // LOAD GROUP ORDER

  function showLoadError(message) {
    console.error(message);

    if (titleElement) {
      titleElement.textContent = "Group order not found";
    }

    if (categoryElement) {
      categoryElement.textContent = "";
    }

    if (contentElement) {
      contentElement.innerHTML =
        '<p class="go-detail-muted">This GO could not be loaded. Please return to the masterlist and try again.</p>';
    }
  }

  if (!titleElement || !categoryElement || !contentElement) {
    console.error(
      "GO page is missing one or more required HTML elements."
    );
    return;
  }

  if (!entryId) {
    showLoadError("No GO ID was supplied in the page URL.");
    return;
  }

  fetch(DATA_URL)
    .then(response => {
      if (!response.ok) {
        throw new Error(
          `Could not load Notion data (${response.status}).`
        );
      }

      return response.json();
    })
    .then(data => {
      const blocks = data.blocks || [];

      let match = null;
      let category = "";

      for (const block of blocks) {
        if (
          block.type !== "child_database" ||
          !block.database
        ) {
          continue;
        }

        const found = (block.database.entries || []).find(entry =>
          String(entry.id).toLowerCase() ===
          String(entryId).toLowerCase()
        );

        if (found) {
          match = found;
          category = block.database.title || "";
          break;
        }
      }

      if (!match) {
        throw new Error(
          `No GO entry matched ID: ${entryId}`
        );
      }

      const title =
        match.title &&
        match.title.trim() &&
        match.title.trim() !== "Untitled"
          ? match.title.trim()
          : "Untitled GO";

      document.title = `${title} | Leelee's Archive`;
      titleElement.textContent = title;

      categoryElement.textContent =
        CATEGORY_LABELS[category] || category;

      const status = propertyText(match.properties?.Status);
      const note = propertyText(match.properties?.Note);

      let html = "";

      if (status) {
        html += `
          <p class="go-detail-status">
            <strong>Status:</strong> ${status}
          </p>
        `;
      }

      if (note) {
        html += `
          <p class="go-detail-note">${note}</p>
        `;
      }

      if (!match.accessible) {
        html += `
          <p class="go-detail-muted">
            The detailed Notion page is not currently shared
            with the website integration.
          </p>
        `;
      } else {
        html += renderBlocks(
          orderSections(match.content || [])
        );
      }

      contentElement.innerHTML = html ||
        '<p class="go-detail-muted">No additional details have been added yet.</p>';
    })
    .catch(showLoadError);

})();
