// movies.js
import { state, DOM, showToast, escapeHtml, updateViewModeUI } from './main.js';

function formatRuntime(minutes) {
    const m = parseInt(minutes, 10);
    if (!m || isNaN(m) || m <= 0) return "—";
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h === 0) return `${rem} min`;
    return rem === 0 ? `${h}h` : `${h}h ${String(rem).padStart(2, "0")}`;
}

function formatVersionLabel(versionRaw) {
    if (!versionRaw) return "";
    const s = versionRaw.toLowerCase();
    if (s.includes("director")) return "Director's Cut";
    if (s.includes("extended")) return "Version longue";
    if (s.includes("collector")) return "Édition Collector";
    if (s.includes("special")) return "Édition Spéciale";
    return versionRaw;
}

function buildEditButtonHtml(m, tmdbId) {
    return `<button class="edit-btn"
        data-rowid="${m.rowid}"
        data-poster="${escapeHtml(m.poster_path || '')}"
        data-tmdb-id="${escapeHtml(tmdbId)}"
        data-title="${escapeHtml(m.title)}"
        data-year="${escapeHtml(m.year || '')}"
        data-format="${escapeHtml(m.format || '')}"
        data-status="${escapeHtml(m.status || '')}"
        data-version="${escapeHtml(m.version || '')}"
        data-country="${escapeHtml(m.country || '')}"
        data-language="${escapeHtml(m.language || '')}"
        data-region="${escapeHtml(m.region || '')}"
        data-disc_count="${escapeHtml(m.disc_count || '')}"
        data-notes="${escapeHtml(m.notes || '')}"
        title="Modifier les informations">
        <i class="fas fa-pen"></i>
    </button>`;
}

export async function loadMovies(page=1, query="", sort=state.currentSort, startsWithLetter="", status=state.currentStatus, formats=[]) {
    state.currentPage = page;
    state.currentQuery = query;
    state.currentSort = sort;
    state.currentStatus = status;
    state.currentFormats = formats || [];

    const isEditMode = !!(DOM.posterGrid && DOM.posterGrid.classList.contains("edit-mode"));
    const shouldGroup = state.groupSagas && !state.currentCollection && !isEditMode;

    let url = `/api/search?page=${page}&sort=${encodeURIComponent(sort)}&status=${encodeURIComponent(status)}&group_sagas=${shouldGroup ? 1 : 0}`;
    if (typeof state.pageSize !== 'undefined' && state.pageSize !== null) url += `&page_size=${encodeURIComponent(state.pageSize)}`;
    if (query) url += `&q=${encodeURIComponent(query)}`;
    if (startsWithLetter) url += `&starts_with=${encodeURIComponent(startsWithLetter)}`;
    if (formats && formats.length) url += `&formats=${encodeURIComponent(formats.join(","))}`;
    if (state.currentCollection && state.currentCollection.id) {
        url += `&collection_id=${encodeURIComponent(state.currentCollection.id)}`;
    }

    const res = await fetch(url);
    const data = await res.json();

    // Update saga breadcrumb banner
    if (DOM.sagaBanner) {
        if (state.currentCollection) {
            DOM.sagaBanner.classList.remove("hidden");
            const displayName = (data.collection && data.collection.name) || state.currentCollection.name || "Saga";
            if (DOM.sagaBannerName) DOM.sagaBannerName.textContent = displayName;
            if (DOM.sagaBannerCount) DOM.sagaBannerCount.textContent = `(${data.total} film${data.total > 1 ? "s" : ""})`;
        } else {
            DOM.sagaBanner.classList.add("hidden");
        }
    }

    updateViewModeUI();
    const isList = state.viewMode === "list";

    // Render grid cards OR list rows
    DOM.posterGrid.innerHTML = "";

    if (isList && data.movies.length > 0) {
        const headerRow = document.createElement("div");
        headerRow.className = "list-header-row";
        headerRow.innerHTML = `
            <span class="col-poster"></span>
            <span class="col-title">Titre</span>
            <span class="col-year">Année</span>
            <span class="col-format">Format</span>
            <span class="col-runtime">Durée</span>
            <span class="col-status">Statut</span>
            <span class="col-saga">Saga</span>
            <span class="col-version">Version</span>
            <span class="col-notes">Notes</span>
            <span class="col-actions"></span>
        `;
        DOM.posterGrid.appendChild(headerRow);
    }

    if (data.movies.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "Aucun film trouvé.";
        DOM.posterGrid.appendChild(empty);
    }

    data.movies.forEach(m => {
        if (m.is_saga) {
            if (isList) {
                const row = document.createElement("div");
                row.className = "list-row saga-row";
                row.dataset.collectionId = m.collection_id;
                row.dataset.collectionName = m.title;
                row.innerHTML = `
                    <div class="col-poster">
                        ${m.poster_path
                            ? `<img src="${escapeHtml(m.poster_path)}" alt="" loading="lazy">`
                            : `<div class="list-poster-placeholder"><i class="fas fa-layer-group"></i></div>`}
                    </div>
                    <div class="col-title">
                        <span class="saga-title-text">
                            <i class="fas fa-layer-group saga-icon"></i>
                            ${escapeHtml(m.title)}
                        </span>
                        <span class="saga-pill">${m.movie_count} films</span>
                    </div>
                    <div class="col-year">${escapeHtml(m.year || "—")}</div>
                    <div class="col-format">${m.format ? `<span class="list-badge format">${escapeHtml(m.format)}</span>` : "—"}</div>
                    <div class="col-runtime">${formatRuntime(m.runtime)}</div>
                    <div class="col-status">${m.status === "wanted" ? `<span class="list-badge wanted">Recherché</span>` : `<span class="list-badge owned">Possédé</span>`}</div>
                    <div class="col-saga"><span class="saga-pill">Saga</span></div>
                    <div class="col-version">—</div>
                    <div class="col-notes">—</div>
                    <div class="col-actions"><i class="fas fa-chevron-right saga-chevron"></i></div>
                `;
                DOM.posterGrid.appendChild(row);
            } else {
                const card = document.createElement("div");
                card.className = "poster-card saga-card";
                card.dataset.collectionId = m.collection_id;
                card.dataset.collectionName = m.title;
                card.title = `Ouvrir la saga ${m.title} (${m.movie_count} films)`;
                card.innerHTML = `
                    <span class="badge saga-badge"><i class="fas fa-layer-group"></i> ${m.movie_count} films</span>
                    ${m.poster_path
                        ? `<img src="${escapeHtml(m.poster_path)}" alt="${escapeHtml(m.title)}" loading="lazy">`
                        : `<div class="saga-poster-placeholder"><i class="fas fa-layer-group"></i><span>${escapeHtml(m.title)}</span></div>`}
                    <div class="saga-card-footer">
                        <div class="saga-card-name">${escapeHtml(m.title)}</div>
                        ${m.year ? `<div class="saga-card-meta">${escapeHtml(m.year)}</div>` : ""}
                    </div>
                `;
                DOM.posterGrid.appendChild(card);
            }
            return;
        }

        const versionRaw = (m.version || '').toString().trim();
        const isNonTheatrical = versionRaw && versionRaw.toLowerCase() !== 'theatrical';
        const shortVersion = formatVersionLabel(versionRaw);
        const tmdbQuery = encodeURIComponent((m.title || "") + (m.year ? ` ${m.year}` : ""));
        const tmdbSearchUrl = `https://www.themoviedb.org/search?query=${tmdbQuery}`;
        const tmdbId = m.tmdb_id || m.tmdbId || '';
        const tmdbUrl = tmdbId ? `https://www.themoviedb.org/movie/${tmdbId}` : tmdbSearchUrl;

        if (isList) {
            const row = document.createElement("div");
            row.className = "list-row";
            row.dataset.rowid = m.rowid;
            row.innerHTML = `
                <label class="select-wrap list-select-wrap"><input type="checkbox" class="select-checkbox" data-rowid="${m.rowid}"></label>
                <div class="col-poster">
                    ${m.poster_path
                        ? `<a class="tmdb-link" href="${tmdbUrl}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(m.poster_path)}" alt="" loading="lazy"></a>`
                        : `<div class="list-poster-placeholder"><i class="fas fa-film"></i></div>`}
                </div>
                <div class="col-title">
                    <a class="tmdb-link list-title-link" href="${tmdbUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.title)}</a>
                </div>
                <div class="col-year">${escapeHtml(m.year || "—")}</div>
                <div class="col-format">${m.format ? `<span class="list-badge format">${escapeHtml(m.format)}</span>` : "—"}</div>
                <div class="col-runtime">${formatRuntime(m.runtime)}</div>
                <div class="col-status">${m.status === "wanted" ? `<span class="list-badge wanted">Recherché</span>` : `<span class="list-badge owned">Possédé</span>`}</div>
                <div class="col-saga">${m.collection_name ? `<button type="button" class="saga-pill saga-link-btn" data-collection-id="${m.collection_id}" data-collection-name="${escapeHtml(m.collection_name)}">${escapeHtml(m.collection_name)}</button>` : "—"}</div>
                <div class="col-version">${escapeHtml(shortVersion || "—")}</div>
                <div class="col-notes" title="${escapeHtml(m.notes || '')}">${escapeHtml(m.notes || "—")}</div>
                <div class="col-actions">${buildEditButtonHtml(m, tmdbId)}</div>
            `;
            DOM.posterGrid.appendChild(row);
        } else {
            const card = document.createElement("div");
            card.className = "poster-card";
            card.dataset.rowid = m.rowid;
            card.innerHTML = `
                <label class="select-wrap"><input type="checkbox" class="select-checkbox" data-rowid="${m.rowid}"></label>
                ${m.status === "wanted" ? `<span class="badge wanted">RECHERCHÉ</span>` : ""}
                ${isNonTheatrical ? `<span class="badge version" title="${escapeHtml(shortVersion)}">${escapeHtml(shortVersion)}</span>` : ""}
                ${m.format ? `<span class="badge format" title="${escapeHtml(m.format)}">${escapeHtml(m.format)}</span>` : ""}
                ${m.poster_path
                    ? `<a class="tmdb-link" href="${tmdbUrl}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(m.poster_path)}" loading="lazy"></a>`
                    : `<a class="tmdb-link" href="${tmdbUrl}" target="_blank" rel="noopener noreferrer"><div style="aspect-ratio:2/3;display:flex;align-items:center;justify-content:center;padding:12px;text-align:center;color:#aaa;background:#1a1a1a;">${escapeHtml(m.title)}</div></a>`}
                <div class="poster-title">${escapeHtml(m.title)}</div>
                ${buildEditButtonHtml(m, tmdbId)}
            `;
            DOM.posterGrid.appendChild(card);
        }
    });

    // ensure checkboxes reflect current select-all state (if any)
    const selectAll = document.getElementById('select-all-checkbox');
    if (selectAll && selectAll.checked) {
        document.querySelectorAll('.select-checkbox').forEach(cb => cb.checked = true);
    }

    document.querySelector(".count strong").textContent = data.total;

    // Pagination
    DOM.paginationDiv.innerHTML = "";
    const totalPages = Math.max(1, data.pages || 1);
    if (totalPages > 1 || data.page > 1) {
        if (data.page > 1) {
            const prev = document.createElement("button");
            prev.textContent = "⬅ Préc.";
            prev.onclick = () => loadMovies(data.page - 1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
            DOM.paginationDiv.appendChild(prev);
        }

        const label = document.createElement("span");
        label.textContent = ` Page ${data.page} sur ${totalPages} `;
        DOM.paginationDiv.appendChild(label);

        if (data.page < totalPages) {
            const next = document.createElement("button");
            next.textContent = "Suiv. ➡";
            next.onclick = () => loadMovies(data.page + 1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
            DOM.paginationDiv.appendChild(next);
        }
    }
}

// Click on Saga card, Saga list row, or Saga pill opens that saga
document.addEventListener("click", (e) => {
    const sagaEl = e.target.closest(".saga-card, .saga-row, .saga-link-btn");
    if (!sagaEl) return;
    const cid = sagaEl.dataset.collectionId;
    const cname = sagaEl.dataset.collectionName || "Saga";
    if (!cid) return;
    e.preventDefault();
    state.currentCollection = { id: parseInt(cid, 10), name: cname };
    loadMovies(1, state.currentQuery, state.currentSort, "", state.currentStatus, state.currentFormats);
});

// Saga Back button
if (DOM.sagaBackBtn) {
    DOM.sagaBackBtn.addEventListener("click", () => {
        state.currentCollection = null;
        loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
    });
}

// Prevent poster link navigation when in edit-mode
document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('.tmdb-link');
    if (!link) return;
    if (DOM.posterGrid && DOM.posterGrid.classList.contains('edit-mode')) {
        e.preventDefault();
        e.stopPropagation();
    }
});

// Initialize bulk selection handlers (select-all, delete selected)
export function initBulkActions(){
    const selectAll = document.getElementById('select-all-checkbox');
    const deleteBtn = document.getElementById('delete-selected-btn');
    const toggleBtn = document.getElementById('toggle-edit-mode');
    const posterToolbar = document.querySelector('.poster-toolbar');
    const posterGridEl = DOM.posterGrid;
    if(!selectAll || !deleteBtn) return;

    function updateDeleteState(){
        const any = document.querySelectorAll('.select-checkbox:checked').length > 0;
        deleteBtn.disabled = !any;
        const applyBtnLocal = document.getElementById('apply-bulk-btn');
        if(applyBtnLocal) applyBtnLocal.disabled = !any;
        const collAddBtn = document.getElementById('bulk-add-collection-btn');
        if(collAddBtn) collAddBtn.disabled = !any;
    }

    selectAll.addEventListener('change', (e) => {
        const checked = !!e.target.checked;
        document.querySelectorAll('.select-checkbox').forEach(cb => cb.checked = checked);
        updateDeleteState();
    });

    // Edit mode toggle: show/hide checkboxes and temporarily ungroup sagas so every movie is selectable
    if(toggleBtn && posterGridEl && posterToolbar){
        toggleBtn.addEventListener('click', () => {
            const entering = !posterGridEl.classList.contains('edit-mode');
            if(entering){
                posterGridEl.classList.add('edit-mode');
                posterToolbar.classList.add('editing');
                toggleBtn.textContent = 'Terminer';
                deleteBtn.disabled = true;
                selectAll.checked = false;
                const applyBtnLocal = document.getElementById('apply-bulk-btn');
                if(applyBtnLocal) applyBtnLocal.disabled = true;
                const collAddBtn = document.getElementById('bulk-add-collection-btn');
                if(collAddBtn) collAddBtn.disabled = true;
            } else {
                posterGridEl.classList.remove('edit-mode');
                posterToolbar.classList.remove('editing');
                toggleBtn.textContent = 'Modifier';
                selectAll.checked = false;
                document.querySelectorAll('.select-checkbox').forEach(cb => cb.checked = false);
                deleteBtn.disabled = true;
                const applyBtnLocal = document.getElementById('apply-bulk-btn');
                if(applyBtnLocal) applyBtnLocal.disabled = true;
                const collAddBtn = document.getElementById('bulk-add-collection-btn');
                if(collAddBtn) collAddBtn.disabled = true;
            }
            if (state.groupSagas && !state.currentCollection) {
                loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
            }
        });
    }

    // delegate checkbox changes
    document.addEventListener('change', (e) => {
        if(e.target && e.target.classList && e.target.classList.contains('select-checkbox')){
            updateDeleteState();
            const all = document.querySelectorAll('.select-checkbox');
            if(all.length && Array.from(all).every(c => c.checked)) selectAll.checked = true;
            if(!e.target.checked) selectAll.checked = false;
        }
    });

    deleteBtn.addEventListener('click', async () => {
        const selected = Array.from(document.querySelectorAll('.select-checkbox:checked')).map(cb => cb.dataset.rowid).filter(Boolean);
        if(!selected.length) return;
        if(!confirm(`Supprimer les ${selected.length} film(s) sélectionné(s) ? Cette action est irréversible.`)) return;
        try{
            const res = await fetch('/delete_bulk', {
                method: 'POST',
                headers: {'Content-Type':'application/json', 'X-Requested-With':'XMLHttpRequest'},
                body: JSON.stringify({rowids: selected})
            });
            if(res.ok){
                const j = await res.json();
                showToast('Supprimé', `${j.deleted || selected.length} film(s) supprimé(s)` , '');
                await loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
                selectAll.checked = false; updateDeleteState();
            } else {
                showToast('Échec de la suppression', 'Erreur serveur', '');
            }
        }catch(err){
            console.error('bulk delete error', err);
            showToast('Échec de la suppression', 'Erreur réseau', '');
        }
    });

    // Bulk apply (status/format/version)
    const applyBtn = document.getElementById('apply-bulk-btn');
    if(applyBtn){
        applyBtn.addEventListener('click', async () => {
            const selected = Array.from(document.querySelectorAll('.select-checkbox:checked')).map(cb => cb.dataset.rowid).filter(Boolean);
            if(!selected.length){ showToast('Aucune sélection', 'Sélectionnez d\'abord des films', ''); return; }
            const status = document.getElementById('bulk-status-select')?.value || '';
            const format = document.getElementById('bulk-format-select')?.value || '';
            const version = document.getElementById('bulk-version-input')?.value.trim() || '';
            const fields = {};
            if(status) fields.status = status;
            if(format) fields.format = format;
            if(version) fields.version = version;
            if(Object.keys(fields).length === 0){ showToast('Aucun changement', 'Choisissez un champ à appliquer', ''); return; }
            if(!confirm(`Appliquer les modifications à ${selected.length} film(s) ?`)) return;
            const changes = [];
            if(fields.status) changes.push(`Statut → ${fields.status === 'owned' ? 'Possédé' : 'Recherché'}`);
            if(fields.format) changes.push(`Format → ${fields.format}`);
            if(fields.version) changes.push(`Version → ${fields.version}`);
            const summary = changes.join(' ; ');
            try{
                const res = await fetch('/update_bulk', {
                    method: 'POST',
                    headers: {'Content-Type':'application/json', 'X-Requested-With':'XMLHttpRequest'},
                    body: JSON.stringify({rowids: selected, fields})
                });
                if(res.ok){
                    const j = await res.json();
                    showToast('Mis à jour', `${j.updated || selected.length} film(s) mis à jour — ${summary}`, '');
                    await loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
                    document.querySelectorAll('.select-checkbox').forEach(cb => cb.checked = false);
                    if(document.getElementById('select-all-checkbox')) document.getElementById('select-all-checkbox').checked = false;
                    applyBtn.disabled = true;
                } else {
                    showToast('Échec de la mise à jour', 'Erreur serveur', '');
                }
            }catch(err){
                console.error('bulk update error', err);
                showToast('Échec de la mise à jour', 'Erreur réseau', '');
            }
        });
    }

    // Bulk add to collection / saga
    const bulkAddBtn = document.getElementById('bulk-add-collection-btn');
    if(bulkAddBtn){
        bulkAddBtn.addEventListener('click', async () => {
            const selected = Array.from(document.querySelectorAll('.select-checkbox:checked')).map(cb => cb.dataset.rowid).filter(Boolean);
            if(!selected.length){ showToast('Aucune sélection', 'Sélectionnez d\'abord des films', ''); return; }
            const collInput = document.getElementById('bulk-collection-input')?.value || '';
            if(!collInput.trim()){ showToast('Aucune saga', 'Entrez un nom de saga', ''); return; }
            const collNames = collInput.split(',').map(s=>s.trim()).filter(Boolean);
            if(collNames.length===0){ showToast('Aucune saga', 'Entrez un nom de saga', ''); return; }
            if(!confirm(`Ajouter ${selected.length} film(s) à la saga : ${collNames.join(', ')} ?`)) return;
            try{
                const res = await fetch('/add_bulk_collections', {
                    method: 'POST',
                    headers: {'Content-Type':'application/json', 'X-Requested-With':'XMLHttpRequest'},
                    body: JSON.stringify({rowids: selected, collections: collNames})
                });
                if(res.ok){
                    const j = await res.json();
                    showToast('Saga mise à jour', `${j.added || 0} film(s) ajouté(s) — ${collNames.join(', ')}`, '');
                    await loadMovies(1, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
                    document.querySelectorAll('.select-checkbox').forEach(cb => cb.checked = false);
                    if(document.getElementById('select-all-checkbox')) document.getElementById('select-all-checkbox').checked = false;
                    bulkAddBtn.disabled = true;
                    document.getElementById('bulk-collection-input').value = '';
                } else {
                    showToast('Échec de l\'ajout', 'Erreur serveur', '');
                }
            }catch(err){
                console.error('bulk add collections error', err);
                showToast('Échec de l\'ajout', 'Erreur réseau', '');
            }
        });
    }
}
