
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

  // --------------------------------------------------
  // GENERAL HELPERS
  // --------------------------------------------------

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
      let text = escapeHtml(
        item.plain_text || item.text?.content || ""
      );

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
      const url = safeUrl(
        type === "email" ? `mailto:${value}` : value
      );

      return url
        ? `<a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`
        : escapeHtml(value || "");
    }

    return "";
  }

  // --------------------------------------------------
  // DATABASE RENDERING
  // --------------------------------------------------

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

  // --------------------------------------------------
  // IMAGE RENDERING
  // --------------------------------------------------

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

  // --------------------------------------------------
  // CONTENT RENDERING
  // --------------------------------------------------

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

            if (type === "toggle") {
        return `
          <section class="go-content-toggle">
            <h3 class="go-content-subheading">${fallbackText}</h3>
            ${renderBlocks(block.children || [])}
          </section>
        `;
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

      if (
        type === "bookmark" ||
        type === "embed" ||
        type === "link_preview"
      ) {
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

  // --------------------------------------------------
  // GENERAL HELPERS
  // --------------------------------------------------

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
      let text = escapeHtml(
        item.plain_text || item.text?.content || ""
      );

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
      const url = safeUrl(
        type === "email" ? `mailto:${value}` : value
      );

      return url
        ? `<a class="go-detail-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`
        : escapeHtml(value || "");
    }

    return "";
  }

  // --------------------------------------------------
  // DATABASE RENDERING
  // --------------------------------------------------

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

  // --------------------------------------------------
  // IMAGE RENDERING
  // --------------------------------------------------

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

  // --------------------------------------------------
  // CONTENT RENDERING
  // --------------------------------------------------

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

      if (
        type === "bookmark" ||
        type === "embed" ||
        type === "link_preview"
      ) {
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

  // --------------------------------------------------
  // SECTION HEADING RECOGNITION
  // --------------------------------------------------

  function getHeadingText(blocks) {
    const heading = blocks.find(block =>
      [
        "heading_1",
        "heading_2",
        "heading_3",
        "heading_4"
      ].includes(block.type)
    );

    if (!heading) return "";

    return [
      heading.text || "",
      ...(heading.rich_text || []).map(item =>
        item.plain_text || item.text?.content || ""
      )
    ].join(" ").trim();
  }

  function normalizeHeading(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/€/g, " euro ")
      .replace(/\beur\b/g, " euro ")
      .replace(/&/g, " and ")
      .replace(/[+]/g, " and ")
      .replace(/[\/\\]/g, " and ")
      .replace(/[()[\]{}.,:;_–—-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hasWord(text, words) {
    return words.some(word => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      return new RegExp(`(^|\\s)${escaped}(\\s|$)`, "i")
        .test(text);
    });
  }

  function getSectionInfo(section) {
    const originalHeading = getHeadingText(section);
    const heading = normalizeHeading(originalHeading);

    const info = {
      originalHeading,
      heading,
      kind: "custom",
      components: [],
      isTotal: false,
      isBreakdown: false
    };

    if (!heading) return info;

    // ------------------------------------------------
    // NOTE
    // ------------------------------------------------

    if (
      /^(note|notes|additional notes|extra notes)$/.test(heading)
    ) {
      info.kind = "note";
      return info;
    }

    // ------------------------------------------------
    // JOINER
    // ------------------------------------------------

    const joinerAliases = [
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
    ];

    if (
      joinerAliases.some(alias =>
        new RegExp(`(^|\\s)${alias}(\\s|$)`).test(heading)
      )
    ) {
      info.kind = "joiner";
      return info;
    }

    // ------------------------------------------------
    // CLAIMS
    // ------------------------------------------------

    const isNumberOfClaims =
      /\b(no|number|total)\s+of\s+claims\b/.test(heading) ||
      /\bclaims\s+(count|total|tot)\b/.test(heading) ||
      /\bno\s+claims\b/.test(heading);

    if (isNumberOfClaims) {
      info.kind = "claims-count";
      return info;
    }

    const claimAliases = [
      "claim",
      "claims",
      "member",
      "members",
      "member claim",
      "member claims",
      "member list",
      "claimed items",
      "item",
      "items",
      "item claim",
      "item claims",
      "member items",
      "claim list",
      "item list",
      "selected items"
    ];

    if (
      claimAliases.some(alias =>
        heading === alias ||
        heading.startsWith(alias + " ") ||
        heading.endsWith(" " + alias)
      )
    ) {
      info.kind = "claims";
      return info;
    }

    // ------------------------------------------------
    // PAYMENT COMPONENTS
    // ------------------------------------------------

    const componentDefinitions = [
      {
        key: "initials",
        aliases: ["initial", "initials"]
      },
      {
        key: "ems",
        aliases: ["ems", "ems shipping"]
      },
      {
        key: "cust",
        aliases: ["cust", "custom", "customs"]
      },
      {
        key: "doms",
        aliases: [
          "doms",
          "domestic",
          "domestic shipping",
          "domestic delivery"
        ]
      },
      {
        key: "fees",
        aliases: ["fee", "fees", "additional fee", "additional fees"]
      }
    ];

    for (const definition of componentDefinitions) {
      const matches = definition.aliases.some(alias => {
        return new RegExp(
          `(^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`
        ).test(heading);
      });

      if (matches) {
        info.components.push(definition.key);
      }
    }

    // ------------------------------------------------
    // PAID / PAYMENT STATUS
    // ------------------------------------------------

    if (
      /^(paid|payment|payments|payment status|paid status|status)$/.test(heading)
    ) {
      info.kind = "paid";
      return info;
    }

    // A heading with payment components is classified
    // before checking for unrelated custom headings.

    if (info.components.length) {
      info.isTotal = hasWord(heading, [
        "total",
        "tot",
        "sum",
        "overall"
      ]);

      info.isBreakdown = hasWord(heading, [
        "breakdown",
        "details",
        "detail",
        "list"
      ]);

      if (info.components.length === 1) {
        info.kind = "individual-payment";
      } else {
        info.kind = "combined-payment";
      }

      return info;
    }

    // ------------------------------------------------
    // ADDITIONAL CLAIM COUNT VARIATIONS
    // ------------------------------------------------

    if (
      heading.includes("claim") &&
      hasWord(heading, ["total", "tot", "count", "number"])
    ) {
      info.kind = "claims-count";
      return info;
    }

    return info;
  }

  // --------------------------------------------------
  // SECTION ORDERING
  // --------------------------------------------------

  function getPaymentOrder(component) {
    const order = {
      ems: 1,
      cust: 2,
      doms: 3,
      fees: 4,
      initials: 0
    };

    return order[component] ?? 99;
  }

  function getSectionPriority(info) {
    const fixedOrder = {
      joiner: 1,
      claims: 2,
      initials: 3,
      "claims-count": 4
    };

    if (fixedOrder[info.kind] !== undefined) {
      return fixedOrder[info.kind];
    }

    if (info.kind === "individual-payment") {
      return 10;
    }

    if (info.kind === "combined-payment") {
      return 20;
    }

    if (info.kind === "paid") {
      return 30;
    }

    if (info.kind === "custom") {
      return 40;
    }

    if (info.kind === "note") {
      return 50;
    }

    return 40;
  }

  function getPaymentSortKey(info) {
    const components = info.components
      .slice()
      .sort((a, b) => getPaymentOrder(a) - getPaymentOrder(b));

    return components.map(getPaymentOrder);
  }

  function comparePaymentSections(a, b) {
    const aKey = getPaymentSortKey(a.info);
    const bKey = getPaymentSortKey(b.info);

    const maxLength = Math.max(aKey.length, bKey.length);

    for (let i = 0; i < maxLength; i++) {
      const aValue = aKey[i] ?? 99;
      const bValue = bKey[i] ?? 99;

      if (aValue !== bValue) {
        return aValue - bValue;
      }
    }

    // Individual breakdowns before totals.
    if (a.info.isTotal !== b.info.isTotal) {
      return a.info.isTotal ? 1 : -1;
    }

    // Preserve original order when otherwise equal.
    return a.index - b.index;
  }

  function orderSections(blocks) {
    const sections = [];
    let current = [];

    blocks.forEach(block => {
      const isHeading = [
        "heading_1",
        "heading_2",
        "heading_3",
        "heading_4"
      ].includes(block.type);

      if (isHeading && current.length) {
        sections.push(current);
        current = [];
      }

      current.push(block);
    });

    if (current.length) {
      sections.push(current);
    }

    const classified = sections.map((section, index) => ({
      section,
      index,
      info: getSectionInfo(section)
    }));

    // Keep content before the first heading in its original place.
    const preamble = [];
    const actualSections = [];

    for (const item of classified) {
      if (!getHeadingText(item.section)) {
        preamble.push(item);
      } else {
        actualSections.push(item);
      }
    }

    const joiners = actualSections.filter(
      item => item.info.kind === "joiner"
    );

    const claims = actualSections.filter(
      item => item.info.kind === "claims"
    );

    const initials = actualSections.filter(
      item => item.info.kind === "initials"
    );

    const claimsCounts = actualSections.filter(
      item => item.info.kind === "claims-count"
    );

    const individualPayments = actualSections.filter(
      item => item.info.kind === "individual-payment"
    );

    const combinedPayments = actualSections.filter(
      item => item.info.kind === "combined-payment"
    );

    const paid = actualSections.filter(
      item => item.info.kind === "paid"
    );

    const custom = actualSections.filter(
      item => item.info.kind === "custom"
    );

    const notes = actualSections.filter(
      item => item.info.kind === "note"
    );

    // EMS, CUST and DOMS always follow this order.
    // Fees is inserted after the first available one.
    const mainPayments = individualPayments.filter(item =>
      item.info.components.some(component =>
        ["ems", "cust", "doms"].includes(component)
      )
    );

    const feeSections = individualPayments.filter(item =>
      item.info.components.includes("fees")
    );

    const mainOrder = {
      ems: 1,
      cust: 2,
      doms: 3
    };

    mainPayments.sort((a, b) => {
      const aOrder = Math.min(
        ...a.info.components
          .filter(component => mainOrder[component])
          .map(component => mainOrder[component])
      );

      const bOrder = Math.min(
        ...b.info.components
          .filter(component => mainOrder[component])
          .map(component => mainOrder[component])
      );

      return aOrder - bOrder || a.index - b.index;
    });

    const orderedIndividualPayments = [];

    if (mainPayments.length) {
      // Fees follows the first available EMS/CUST/DOMS
      // category, but never follows Initials alone.
      const firstPayment = mainPayments[0];

      orderedIndividualPayments.push(firstPayment);

      orderedIndividualPayments.push(
        ...feeSections.filter(item => item.index > -1)
      );

      orderedIndividualPayments.push(
        ...mainPayments.slice(1)
      );
    } else {
      // If there are no EMS/CUST/DOMS sections,
      // fees remains a payment section after Initials.
      orderedIndividualPayments.push(...feeSections);
    }

    // Combined payment sections follow individual
    // payment sections. Breakdown sections precede totals.
    combinedPayments.sort(comparePaymentSections);

    // All unrecognised sections retain their original
    // relative order and appear after Paid.
    custom.sort((a, b) => a.index - b.index);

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

  // --------------------------------------------------
  // LOAD GROUP ORDER
  // --------------------------------------------------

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
        if (block.type !== "child_database" || !block.database) {
          continue;
        }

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
      categoryElement.textContent =
        CATEGORY_LABELS[category] || category;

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

  // --------------------------------------------------
  // LOAD GROUP ORDER
  // --------------------------------------------------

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
        if (block.type !== "child_database" || !block.database) {
          continue;
        }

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
      categoryElement.textContent =
        CATEGORY_LABELS[category] || category;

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
