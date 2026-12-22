
(() => {
  const DATA_URL = "../data/notion_structure.json";

  const CATEGORY_ORDER = ["GH6", "Ongoing", "Kaddy", "Done"];

  const CATEGORY_LABELS = {
    GH6: "GH6",
    Ongoing: "Misc ongoing",
    Kaddy: "Kaddy batches",
    Done: "Finished"
  };

  const list = document.getElementById("go-card-list");
  const summary = document.getElementById("masterlist-summary");
  const searchInput = document.getElementById("masterlist-search");
  const tabs = [...document.querySelectorAll(".category-tab")];

  let categories = {};
  let activeCategory = "GH6";
  let searchTerm = "";

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  // Remove emojis from the main masterlist display only.
  // Individual GO pages remain unchanged.
  function removeEmojis(value) {
    return String(value ?? "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/[\uFE0E\uFE0F\u200D]/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function propertyText(property) {
    if (!property) return "";

    const type = property.type;
    const value = property[type];

    if (type === "title" || type === "rich_text") {
      return (value || [])
        .map(item => item.plain_text || item.text?.content || "")
        .join("");
    }

    if (type === "select" || type === "status") {
      return value?.name || "";
    }

    if (type === "number") {
      return value == null ? "" : String(value);
    }

    if (type === "checkbox") {
      return value ? "Yes" : "No";
    }

    if (type === "date") {
      return value?.start || "";
    }

    if (type === "url" || type === "email" || type === "phone_number") {
      return value || "";
    }

    return "";
  }

  // Collect every text string from nested Notion data.
  // This includes nested tables, rich text, usernames and claims.
  function deepText(value, output = []) {
    if (value == null) return output;

    if (typeof value === "string") {
      output.push(value);
      return output;
    }

    if (typeof value !== "object") return output;

    if (Array.isArray(value)) {
      value.forEach(item => deepText(item, output));
      return output;
    }

    Object.values(value).forEach(child => {
      deepText(child, output);
    });

    return output;
  }

  function getNote(entry) {
    return propertyText(entry.properties?.Note).trim();
  }

  function getStatus(entry) {
    return propertyText(entry.properties?.Status).trim();
  }

  function getTitle(entry) {
    return entry.title && entry.title !== "Untitled "
      ? entry.title.trim()
      : "Untitled GO";
  }

  function makeSearchable(entry) {
    return [
      entry.title || "",
      ...deepText(entry.properties),
      ...deepText(entry.content)
    ]
      .join(" ")
      .toLocaleLowerCase();
  }

  function sortAlphabetically(entries) {
    return [...entries].sort((a, b) =>
      getTitle(a).localeCompare(getTitle(b), undefined, {
        sensitivity: "base",
        numeric: true
      })
    );
  }

  function getAllEntries() {
    return CATEGORY_ORDER.flatMap(category =>
      (categories[category]?.entries || []).map(entry => ({
        ...entry,
        _category: category,
        _search: makeSearchable(entry)
      }))
    );
  }

  function renderCards() {
    const allEntries = getAllEntries();

    const filteredEntries = searchTerm
      ? allEntries.filter(entry => entry._search.includes(searchTerm))
      : allEntries.filter(entry => entry._category === activeCategory);

    const visibleEntries = sortAlphabetically(filteredEntries);

    summary.textContent = searchTerm
      ? `${visibleEntries.length} result${visibleEntries.length === 1 ? "" : "s"} across all categories`
      : `${visibleEntries.length} group order${visibleEntries.length === 1 ? "" : "s"}`;

    if (!visibleEntries.length) {
      list.innerHTML = '<p class="masterlist-empty">No group orders found.</p>';
      return;
    }

    list.innerHTML = visibleEntries.map(entry => {
      const note = removeEmojis(getNote(entry));
      const status = removeEmojis(getStatus(entry));
      const category = CATEGORY_LABELS[entry._category] || entry._category;
      const title = removeEmojis(getTitle(entry));
      const openUrl = `go.html?id=${encodeURIComponent(entry.id)}`;

      return `
        <article class="go-card">
          <div class="go-card-main">
            <h2 class="go-card-title">${escapeHtml(title)}</h2>

            <div class="go-card-meta">
              <span class="go-card-category">${escapeHtml(category)}</span>
              ${status ? `<span>${escapeHtml(status)}</span>` : ""}
            </div>

            ${note ? `<p class="go-card-note">${escapeHtml(note)}</p>` : ""}
          </div>

          <a class="go-open-button" href="${openUrl}">Open</a>
        </article>
      `;
    }).join("");
  }

  function setCategory(category) {
    activeCategory = category;

    tabs.forEach(tab => {
      const selected = tab.dataset.category === category;

      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-pressed", String(selected));
    });

    renderCards();
  }

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      searchInput.value = "";
      searchTerm = "";
      setCategory(tab.dataset.category);
    });
  });

  searchInput.addEventListener("input", () => {
    searchTerm = searchInput.value.trim().toLocaleLowerCase();

    tabs.forEach(tab => {
      const selected = !searchTerm &&
        tab.dataset.category === activeCategory;

      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-pressed", String(selected));
    });

    renderCards();
  });

  fetch(DATA_URL)
    .then(response => {
      if (!response.ok) {
        throw new Error("Could not load the Notion data.");
      }

      return response.json();
    })
    .then(data => {
      const blocks = data.blocks || [];

      blocks.forEach(block => {
        if (block.type === "child_database" && block.database) {
          const title = block.database.title;

          if (CATEGORY_ORDER.includes(title)) {
            categories[title] = block.database;
          }
        }
      });

      renderCards();
    })
    .catch(error => {
      console.error(error);

      list.innerHTML =
        '<p class="masterlist-empty">The masterlist could not be loaded. Please try again later.</p>';

      summary.textContent = "";
    });
})();
