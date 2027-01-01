// main.js
import { debounce } from './helpers.js';

export const DEFAULT_LIST_COLUMNS = {
    poster: true,
    year: true,
    format: true,
    runtime: true,
    status: false,
    saga: false,
    version: false,
    notes: false
};

function _loadListColumns() {
    try {
        const raw = localStorage.getItem("movieListColumns");
        if (!raw) return { ...DEFAULT_LIST_COLUMNS };
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_LIST_COLUMNS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    } catch {
        return { ...DEFAULT_LIST_COLUMNS };
    }
}

export const state = {
    currentPage: 1,
    currentQuery: "",
    currentSort: localStorage.getItem("movieSort") || "alpha",
    currentStatus: localStorage.getItem("movieStatus") || "",
    currentLetter: localStorage.getItem("movieLetter") || "",
    viewMode: localStorage.getItem("movieViewMode") || "grid",
    groupSagas: localStorage.getItem("movieGroupSagas") === null ? true : (localStorage.getItem("movieGroupSagas") === "true"),
    currentCollection: null,
    listColumns: _loadListColumns()
};

// pageSize may be set from settings (null = server default)
state.pageSize = parseInt(localStorage.getItem('moviePageSize')) || null;

// currentFormats holds an array of selected format filters
state.currentFormats = JSON.parse(localStorage.getItem("movieFormats") || "[]");

// DOM elements
export const DOM = {
    posterGrid: document.querySelector(".poster-grid"),
    paginationDiv: document.querySelector(".pagination"),
    searchInput: document.getElementById("search"),
    viewModeBtn: document.getElementById("view-mode-btn"),
    toggleGroupSagas: document.getElementById("toggle-group-sagas"),
    syncTmdbBtn: document.getElementById("sync-tmdb-btn"),
    listColCheckboxes: document.querySelectorAll(".list-col-checkbox"),
    sagaBanner: document.getElementById("saga-banner"),
    sagaBackBtn: document.getElementById("saga-back-btn"),
    sagaBannerName: document.getElementById("saga-banner-name"),
    sagaBannerCount: document.getElementById("saga-banner-count"),
    alphaButtons: document.querySelectorAll(".alpha-btn"),
    addModal: document.getElementById("add-modal"),
    openAddModalBtn: document.getElementById("open-add-modal-btn"),
    addKeepOpenCheckbox: document.getElementById("add-keep-open"),
    addForm: document.querySelector(".add-form"),
    addFormatSelect: document.querySelector(".add-form select[name='format']"),
    themeLink: document.getElementById("theme-css"),
    skinSelect: document.getElementById("skin-select"),
    sortBtn: document.getElementById("sort-btn"),
    sortDropdown: document.getElementById("sort-dropdown"),
    sortOptions: document.querySelectorAll(".sort-option"),
    toggleAdvancedBtn: document.getElementById("toggle-advanced"),
    advancedFieldsDiv: document.getElementById("advanced-fields"),
    filterBtn: document.getElementById("filter-btn"),
    filterDropdown: document.getElementById("filter-dropdown"),
    filterFormatInputs: document.querySelectorAll(".filter-format input[type='checkbox']"),
    filterStatusInputs: document.querySelectorAll(".filter-status input[type='checkbox']"),
    editModal: document.getElementById("edit-modal"),
    identifyModal: document.getElementById("identify-modal"),
    identifyTitleDisplay: document.getElementById("identify-title-display"),
    identifyResults: document.getElementById("identify-results"),
    deleteBtn: document.getElementById("delete-btn"),
    identifyBtn: document.getElementById("identify-btn"),
    settingsBtn: document.getElementById("settings-btn"),
    settingsDropdown: document.getElementById("settings-dropdown"),
    toggleTitlesCheckbox: document.getElementById("toggle-titles"),
    toggleVersionBadges: document.getElementById("toggle-version-badges"),
    toggleFormatBadges: document.getElementById("toggle-format-badges"),
    posterSizeSlider: document.getElementById("poster-size"),
    toggleHideEditUntilHover: document.getElementById("toggle-hide-edit-until-hover"),
    pageSizeSelect: document.getElementById('page-size-select'),
    toastContainer: document.getElementById("toast-container")
};

// Simple HTML-escape helper
export function escapeHtml(s){
    return String(s ?? "").replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Apply list-view column visibility classes to <body>
export function applyListColumnClasses() {
    for (const [col, visible] of Object.entries(state.listColumns)) {
        document.body.classList.toggle(`hide-col-${col}`, !visible);
    }
}

// Update grid/list toggle button appearance
export function updateViewModeUI() {
    if (!DOM.viewModeBtn) return;
    const isList = state.viewMode === "list";
    DOM.viewModeBtn.innerHTML = isList ? '<i class="fas fa-grip"></i>' : '<i class="fas fa-list"></i>';
    DOM.viewModeBtn.title = isList ? "Passer en vue grille" : "Passer en vue liste";
    DOM.viewModeBtn.classList.toggle("active", isList);
    if (DOM.posterGrid) DOM.posterGrid.classList.toggle("list-view", isList);
}

// Toast notification: title, subtitle, posterUrl
export function showToast(title, subtitle = "", poster = "", duration = 4000){
    const container = DOM.toastContainer;
    if(!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `
        <div class="toast-img">${poster?`<img src="${escapeHtml(poster)}" alt="poster">`:`<div class="toast-placeholder"></div>`}</div>
        <div class="toast-body"><div class="toast-title">${escapeHtml(title)}</div><div class="toast-sub">${escapeHtml(subtitle)}</div></div>
        <button class="toast-close" aria-label="Fermer">&times;</button>
    `;
    container.appendChild(toast);
    requestAnimationFrame(()=> toast.classList.add('show'));

    const remove = ()=>{ toast.classList.remove('show'); setTimeout(()=>{ try{ toast.remove(); }catch{} }, 220); };
    toast.querySelector('.toast-close').addEventListener('click', (e)=>{ e.stopPropagation(); remove(); });
    toast.addEventListener('click', remove);
    setTimeout(remove, duration);
}

// Initialize page
export function initPage() {
    // Restore view mode (grid / list) & list columns
    updateViewModeUI();
    applyListColumnClasses();
    if (DOM.listColCheckboxes) {
        DOM.listColCheckboxes.forEach(cb => {
            const col = cb.dataset.listCol;
            if (col in state.listColumns) cb.checked = !!state.listColumns[col];
        });
    }

    // Restore group sagas toggle
    if (DOM.toggleGroupSagas) {
        DOM.toggleGroupSagas.checked = !!state.groupSagas;
    }

    // Restore saved format
    const savedFormat = localStorage.getItem("movieFormat");
    if(savedFormat && DOM.addFormatSelect) DOM.addFormatSelect.value = savedFormat;
    if(DOM.addFormatSelect){
        DOM.addFormatSelect.addEventListener("change", () => {
            localStorage.setItem("movieFormat", DOM.addFormatSelect.value);
        });
    }

    // Restore saved skin
    const savedSkin = localStorage.getItem("movieSkin") || "dark";
    if(DOM.skinSelect) DOM.skinSelect.value = savedSkin;
    const applyThemeClass = (name) => {
        document.body.classList.remove("theme-dark", "theme-light", "theme-classic");
        if(name === "dark") document.body.classList.add("theme-dark");
        else if(name === "light") document.body.classList.add("theme-light");
        else if(name === "classic") document.body.classList.add("theme-classic");
    };
    applyThemeClass(savedSkin);
    if (savedSkin && DOM.themeLink) {
        if (savedSkin === 'dark') DOM.themeLink.href = '/static/css/dark.css';
        else if (savedSkin === 'light') DOM.themeLink.href = '/static/css/light.css';
        else if (savedSkin === 'classic') DOM.themeLink.href = '/static/css/classic.css';
    }
    if (DOM.skinSelect) DOM.skinSelect.dispatchEvent(new Event("change"));

    // Restore poster title setting
    const showPosterTitles = localStorage.getItem("showPosterTitles") === "true";
    if (DOM.toggleTitlesCheckbox) {
        DOM.toggleTitlesCheckbox.checked = showPosterTitles;
        document.body.classList.toggle("show-poster-titles", showPosterTitles);
    }

    // Restore version/format badge visibility (default: shown)
    const showVersion = localStorage.getItem('showVersionBadge');
    const showFormat = localStorage.getItem('showFormatBadge');
    const versionVisible = showVersion === null ? true : (showVersion === 'true');
    const formatVisible = showFormat === null ? true : (showFormat === 'true');
    if (DOM.toggleVersionBadges) {
        DOM.toggleVersionBadges.checked = versionVisible;
        document.body.classList.toggle('hide-version-badges', !versionVisible);
    }
    if (DOM.toggleFormatBadges) {
        DOM.toggleFormatBadges.checked = formatVisible;
        document.body.classList.toggle('hide-format-badges', !formatVisible);
    }

    // Restore hide-edit-buttons-unless-hover setting (default: ON for clean browsing)
    const hideEdit = localStorage.getItem('hideEditUnlessHover');
    const hideEditVisible = hideEdit === null ? true : (hideEdit === 'true');
    if (DOM.toggleHideEditUntilHover) {
        DOM.toggleHideEditUntilHover.checked = hideEditVisible;
        document.body.classList.toggle('hide-edit-unless-hover', hideEditVisible);
    }

    // Page size select (persisted) — null means use server default
    if (DOM.pageSizeSelect) {
        const saved = localStorage.getItem('moviePageSize');
        if (saved) {
            DOM.pageSizeSelect.value = saved;
            state.pageSize = parseInt(saved) || null;
        }
        DOM.pageSizeSelect.addEventListener('change', (e) => {
            const v = e.target.value;
            if (!v || v === '') {
                localStorage.removeItem('moviePageSize');
                state.pageSize = null;
            } else {
                const n = parseInt(v);
                if (!isNaN(n) && n > 0) {
                    localStorage.setItem('moviePageSize', String(n));
                    state.pageSize = n;
                }
            }
            try { import('./movies.js').then(m=>m.loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats)); } catch(e){}
        });
    }

    // Restore search query
    const savedSearch = localStorage.getItem('movieSearch') || '';
    if (DOM.searchInput && savedSearch) {
        DOM.searchInput.value = savedSearch;
        state.currentQuery = savedSearch;
    }

    // Restore poster size
    const savedPosterSize = localStorage.getItem("posterSize") || 180;
    document.documentElement.style.setProperty("--poster-width", `${savedPosterSize}px`);
    if (DOM.posterGrid) DOM.posterGrid.style.setProperty("--poster-width", `${savedPosterSize}px`);
    if(DOM.posterSizeSlider) DOM.posterSizeSlider.value = savedPosterSize;

    // Advanced options toggle
    if (DOM.toggleAdvancedBtn && DOM.advancedFieldsDiv) {
        const wasVisible = localStorage.getItem("advancedFieldsVisible") === "true";
        DOM.advancedFieldsDiv.style.display = wasVisible ? "flex" : "none";
        DOM.toggleAdvancedBtn.addEventListener("click", () => {
            const currentlyVisible = DOM.advancedFieldsDiv.style.display !== "none";
            DOM.advancedFieldsDiv.style.display = currentlyVisible ? "none" : "flex";
            localStorage.setItem("advancedFieldsVisible", (!currentlyVisible).toString());
        });
    }

    // Add Movie modal open / close
    const openAddModal = () => {
        if (!DOM.addModal) return;
        DOM.addModal.classList.remove("hidden");
        const titleInput = DOM.addForm?.querySelector("input[name='title']");
        if (titleInput) setTimeout(() => titleInput.focus(), 30);
    };
    const closeAddModal = () => {
        if (!DOM.addModal) return;
        DOM.addModal.classList.add("hidden");
    };
    if (DOM.openAddModalBtn && DOM.addModal) {
        DOM.openAddModalBtn.addEventListener("click", openAddModal);
        DOM.addModal.querySelector(".add-close")?.addEventListener("click", closeAddModal);
        DOM.addModal.addEventListener("click", (e) => {
            if (e.target === DOM.addModal) closeAddModal();
        });
    }

    // Close modals or exit saga view with Escape key
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            if (DOM.identifyModal && !DOM.identifyModal.classList.contains("hidden")) {
                DOM.identifyModal.classList.add("hidden");
            } else if (DOM.editModal && !DOM.editModal.classList.contains("hidden")) {
                DOM.editModal.classList.add("hidden");
            } else if (DOM.addModal && !DOM.addModal.classList.contains("hidden")) {
                closeAddModal();
            } else if (state.currentCollection) {
                state.currentCollection = null;
                import('./movies.js').then(m => m.loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats));
            }
        }
    });

    // Restore filters state (formats + status)
    if (DOM.filterFormatInputs) {
        const saved = state.currentFormats || [];
        DOM.filterFormatInputs.forEach(i => { i.checked = saved.includes(i.value); });
    }
    if (DOM.filterStatusInputs) {
        const savedStatus = localStorage.getItem("movieStatus");
        if (savedStatus) {
            DOM.filterStatusInputs.forEach(i => { i.checked = (i.value === savedStatus); });
        } else {
            DOM.filterStatusInputs.forEach(i => { i.checked = true; });
        }
    }

    // Sort & Filter dropdown toggles (close sibling dropdowns)
    if (DOM.sortBtn && DOM.sortDropdown) {
        DOM.sortBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            DOM.sortDropdown.classList.toggle("hidden");
            if(DOM.filterDropdown) DOM.filterDropdown.classList.add("hidden");
            if(DOM.settingsDropdown) DOM.settingsDropdown.classList.add("hidden");
        });
        document.addEventListener("click", () => DOM.sortDropdown.classList.add("hidden"));
    }

    if (DOM.filterBtn && DOM.filterDropdown) {
        DOM.filterBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            DOM.filterDropdown.classList.toggle("hidden");
            if(DOM.sortDropdown) DOM.sortDropdown.classList.add("hidden");
            if(DOM.settingsDropdown) DOM.settingsDropdown.classList.add("hidden");
        });
        DOM.filterDropdown.addEventListener("click", (e) => e.stopPropagation());
        document.addEventListener("click", () => DOM.filterDropdown.classList.add("hidden"));
    }

    // Intercept add-form submission to show a toast and refresh dynamically
    if (DOM.addForm) {
        DOM.addForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const form = DOM.addForm;
            const formData = new FormData(form);
            const chosenFormat = DOM.addFormatSelect?.value || localStorage.getItem("movieFormat") || "Blu-ray";
            try {
                const res = await fetch(form.action || '/add', {
                    method: form.method || 'POST',
                    body: formData,
                    headers: { 'X-Requested-With': 'XMLHttpRequest' }
                });
                if (res.ok) {
                    let json = null;
                    try { json = await res.json(); } catch(e){}
                    const title = (json && json.title) || form.querySelector("input[name='title']")?.value || 'Film';
                    const posterFromResponse = json?.poster_path || '';
                    try {
                        const mod = await import('./movies.js');
                        await mod.loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
                    } catch(e){}
                    showToast(title, 'Ajouté', posterFromResponse);
                    form.reset();
                    if (DOM.addFormatSelect) DOM.addFormatSelect.value = chosenFormat;

                    if (DOM.addKeepOpenCheckbox && DOM.addKeepOpenCheckbox.checked) {
                        const titleInput = form.querySelector("input[name='title']");
                        if (titleInput) titleInput.focus();
                    } else {
                        closeAddModal();
                    }
                } else {
                    form.submit();
                }
            } catch (err) {
                console.error(err);
                form.submit();
            }
        });
    }
}
