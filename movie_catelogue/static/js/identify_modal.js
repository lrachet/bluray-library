// identify_modal.js
import { DOM, state, showToast } from './main.js';
import { loadMovies } from './movies.js';

export function initIdentifyModal() {
    DOM.identifyBtn.addEventListener("click", async () => {
        const title = document.getElementById("edit-title").value.trim();
        const year = document.getElementById("edit-year").value.trim();
        if (!title) return alert("Entrez un titre pour lancer l'identification.");

        DOM.identifyTitleDisplay.textContent = title;
        DOM.identifyResults.innerHTML = "<p>Chargement...</p>";
        DOM.identifyModal.classList.remove("hidden");

        try {
            const params = new URLSearchParams({ title, year });
            const res = await fetch(`/tmdb_suggestions?${params.toString()}`);
            const data = await res.json();

            if (data.length === 0) {
                DOM.identifyResults.innerHTML = "<p>Aucun résultat trouvé.</p>";
                return;
            }

            DOM.identifyResults.innerHTML = "";
            data.forEach(movie => {
                const card = document.createElement("div");
                card.className = "identify-card";
                const releaseYear = movie.release_date?.slice(0, 4) || "";
                const posterThumb = movie.poster_path
                    ? `https://image.tmdb.org/t/p/w300${movie.poster_path}`
                    : "";
                card.innerHTML = `
                    ${posterThumb ? `<img src="${posterThumb}" alt="">` : `<div style="height:200px;background:#222;display:flex;align-items:center;justify-content:center;color:#888;">Pas d'affiche</div>`}
                    <div class="title" style="padding:6px 4px 2px;font-weight:600;">${movie.title}</div>
                    <div class="year" style="padding-bottom:6px;font-size:0.85em;opacity:0.8;">${releaseYear || "N/A"}</div>
                `;
                card.addEventListener("click", async () => {
                    const rowid = document.getElementById("edit-rowid").value;
                    document.getElementById("edit-title").value = movie.title;
                    document.getElementById("edit-year").value = releaseYear;
                    const editTmdb = document.getElementById("edit-tmdb-id");
                    if (editTmdb) editTmdb.value = movie.id || '';

                    // Persist exact selected poster, title, year and TMDb ID immediately
                    if (rowid) {
                        try {
                            await fetch(`/update_movie/${rowid}`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                    title: movie.title,
                                    year: releaseYear,
                                    poster_path: movie.poster_path || "",
                                    tmdb_id: movie.id || null
                                })
                            });
                            showToast(movie.title, "Film identifié", posterThumb);
                            loadMovies(state.currentPage, state.currentQuery, state.currentSort, state.currentLetter, state.currentStatus, state.currentFormats);
                        } catch (err) {
                            console.error("Failed to update movie:", err);
                        }
                    }

                    DOM.identifyModal.classList.add("hidden");
                });
                DOM.identifyResults.appendChild(card);
            });
        } catch (err) {
            console.error(err);
            DOM.identifyResults.innerHTML = "<p>Erreur lors de la récupération des données TMDb.</p>";
        }
    });

    // Close identify modal
    DOM.identifyModal.querySelector(".identify-close").addEventListener("click", () => DOM.identifyModal.classList.add("hidden"));
    DOM.identifyModal.addEventListener("click", (e) => { if (e.target === DOM.identifyModal) DOM.identifyModal.classList.add("hidden"); });
}
