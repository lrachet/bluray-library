// settings.js
import { DOM, state, showToast, applyListColumnClasses, updateViewModeUI } from './main.js';
import { loadMovies } from './movies.js';

export function initSettings() {
    // View mode toggle (Grid <-> List)
    if (DOM.viewModeBtn) {
        DOM.viewModeBtn.addEventListener("click", () => {
            state.viewMode = state.viewMode === "list" ? "grid" : "list";
            localStorage.setItem("movieViewMode", state.viewMode);
            updateViewModeUI();
            loadMovies(state.currentPage, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
        });
    }

    // Group sagas toggle (Plex-style >= 2 movies)
    if (DOM.toggleGroupSagas) {
        DOM.toggleGroupSagas.addEventListener("change", () => {
            state.groupSagas = DOM.toggleGroupSagas.checked;
            localStorage.setItem("movieGroupSagas", String(state.groupSagas));
            if (!state.groupSagas && state.currentCollection) {
                state.currentCollection = null;
            }
            loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
        });
    }

    // List-view visible columns checkboxes
    if (DOM.listColCheckboxes) {
        DOM.listColCheckboxes.forEach(cb => {
            cb.addEventListener("change", () => {
                const col = cb.dataset.listCol;
                if (!col) return;
                state.listColumns[col] = cb.checked;
                localStorage.setItem("movieListColumns", JSON.stringify(state.listColumns));
                applyListColumnClasses();
            });
        });
    }

    // Sync TMDb metadata (runtime & sagas for existing movies)
    if (DOM.syncTmdbBtn) {
        DOM.syncTmdbBtn.addEventListener("click", async () => {
            const btn = DOM.syncTmdbBtn;
            const originalHtml = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Synchronisation...';
            try {
                const res = await fetch("/api/sync_tmdb_metadata", { method: "POST" });
                const data = await res.json();
                if (res.ok) {
                    const msg = `${data.updated_runtime || 0} durée(s), ${data.sagas_linked || 0} association(s) saga`;
                    showToast("Synchronisation TMDb terminée", msg, "");
                    loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
                } else {
                    showToast("Synchronisation impossible", data.error || "Erreur serveur", "");
                }
            } catch (err) {
                console.error(err);
                showToast("Erreur réseau", "Impossible de contacter le serveur", "");
            } finally {
                btn.disabled = false;
                btn.innerHTML = originalHtml;
            }
        });
    }

    // Dropdown toggle
    if(DOM.settingsBtn && DOM.settingsDropdown){
        DOM.settingsBtn.addEventListener("click", e => {
            e.stopPropagation();
            DOM.settingsDropdown.classList.toggle("hidden");
            if (DOM.sortDropdown) DOM.sortDropdown.classList.add("hidden");
            if (DOM.filterDropdown) DOM.filterDropdown.classList.add("hidden");
        });

        DOM.settingsDropdown.addEventListener('click', (e) => { e.stopPropagation(); });

        document.addEventListener("click", () => {
            DOM.settingsDropdown.classList.add("hidden");
        });
    }

    // Toggle poster titles
    if(DOM.toggleTitlesCheckbox){
        DOM.toggleTitlesCheckbox.addEventListener("change", () => {
            localStorage.setItem("showPosterTitles", DOM.toggleTitlesCheckbox.checked);
            document.body.classList.toggle("show-poster-titles", DOM.toggleTitlesCheckbox.checked);
        });
    }

    // Toggle version badges
    if(DOM.toggleVersionBadges){
        DOM.toggleVersionBadges.addEventListener('change', () => {
            localStorage.setItem('showVersionBadge', DOM.toggleVersionBadges.checked);
            document.body.classList.toggle('hide-version-badges', !DOM.toggleVersionBadges.checked);
        });
    }

    // Toggle format badges
    if(DOM.toggleFormatBadges){
        DOM.toggleFormatBadges.addEventListener('change', () => {
            localStorage.setItem('showFormatBadge', DOM.toggleFormatBadges.checked);
            document.body.classList.toggle('hide-format-badges', !DOM.toggleFormatBadges.checked);
        });
    }

    // Toggle hide edit buttons until hover
    if(DOM.toggleHideEditUntilHover){
        DOM.toggleHideEditUntilHover.addEventListener('change', () => {
            localStorage.setItem('hideEditUnlessHover', DOM.toggleHideEditUntilHover.checked);
            document.body.classList.toggle('hide-edit-unless-hover', DOM.toggleHideEditUntilHover.checked);
        });
    }

    // Poster size slider
    if(DOM.posterSizeSlider){
        DOM.posterSizeSlider.addEventListener('input', () => {
            const size = DOM.posterSizeSlider.value;
            localStorage.setItem("posterSize", size);
            document.documentElement.style.setProperty("--poster-width", `${size}px`);
            if (DOM.posterGrid) DOM.posterGrid.style.setProperty("--poster-width", `${size}px`);
        });
    }
}
