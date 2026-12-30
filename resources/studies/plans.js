// Integrate the study panels with the saved scenario and the primary map.
(() => {
    const embedded = document.documentElement.hasAttribute('data-panel') && window.parent !== window;
    const notify = (action, id) => {
        if (embedded) parent.postMessage({ scope: 'atlas-tool', action, id }, location.origin);
    };
    const nav = {
        map: 'peta',
        analysis: 'analisis',
        budget: 'anggaran',
        province: 'wilayah',
        sources: 'data',
    };
    const path = (id = workspace.id) => {
        const qs = new URLSearchParams({ plan: id });
        if (geoKab) qs.set('kab', geoKab);
        if (geoKec) qs.set('kec', geoKec);
        const from = new URLSearchParams(location.search).get('asal');
        if (id === workspace.id && Object.values(nav).includes(from)) {
            if (['peta', 'analisis', 'anggaran'].includes(from)) qs.set('lanjut', '1');
            return '/' + from + '?' + qs;
        }
        return '/' + nav[page] + '?' + qs;
    };
    const back = document.createElement('a');
    back.id = 'backToPlan';
    back.innerHTML = ico('back') + '<span>Ringkasan</span>';
    back.title = 'Kembali ke ringkasan Laravel';
    back.setAttribute('aria-label', back.title);
    back.href = path();
    back.onclick = () => {
        back.href = path();
    };
    $('planLibrary').before(back);
    const current = workspace.plans.find((p) => p.id === workspace.id);
    const settings = () => ({
        sat: budgetOptions.sat,
        hub: budgetOptions.hub,
        depot: savedPrice(depotPriceKey, null),
        rates: budgetOptions.rates,
        log: budgetOptions.log,
        profile: profileName(weights),
        ...(profileName(weights) === 'Kustom' ? { custom: weights } : {}),
        config: Object.fromEntries(Object.keys(regionDefaults).map((k) => [k, d.config[k]])),
        transfers: run.execution.transfers.filter((t) => t.active).map((t) => t.key),
    });
    let saved = JSON.stringify(settings());
    const changed = () => JSON.stringify(settings()) !== saved;
    window.addEventListener('beforeunload', (event) => {
        if (changed()) {
            event.preventDefault();
            event.returnValue = true;
        }
    });
    $('planLibrary').onclick = () => {
        openModal(
            'Rencana aktif · ' + esc(current.name),
            'Rencana tersimpan',
            '<form id="planForm"><label class="fld">Buka rencana<select id="planChoice">' +
                workspace.plans
                    .map(
                        (p) =>
                            '<option value="' +
                            p.id +
                            '" ' +
                            (p.id === workspace.id ? 'selected' : '') +
                            '>' +
                            esc(p.name) +
                            '</option>',
                    )
                    .join('') +
                '</select></label><label class="fld">Nama rencana baru<input type="text" name="name" maxlength="80" required></label>' +
                '<p class="details">' +
                (changed() ? 'Ada perubahan yang belum disimpan. ' : '') +
                'Salinan mencakup seluruh NTT.</p>' +
                '<p class="plan-error" role="alert"></p><div class="modal-actions"><button class="ghost" data-close type="button">Batal</button>' +
                '<button class="primary" type="submit">Simpan salinan</button></div></form>',
        );
        const form = $('planForm');
        if (embedded) {
            $('planChoice').closest('label').remove();
            form.querySelector('[data-close]').textContent = 'Batalkan perubahan';
        }
        form.elements.name.value = 'Rencana ' + (workspace.plans.length + 1);
        if (!embedded)
            $('planChoice').onchange = (e) => {
                location.href = '/kajian/' + nav[page] + '?plan=' + e.target.value;
            };
        form.onsubmit = async (e) => {
            e.preventDefault();
            const submit = form.querySelector('[type=submit]'),
                msg = form.querySelector('[role=alert]');
            const payload = { name: form.elements.name.value.trim(), ...settings() };
            submit.disabled = true;
            submit.textContent = 'Menghitung…';
            msg.textContent = '';
            try {
                const response = await fetch('/plans', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-CSRF-TOKEN': document.querySelector('meta[name=csrf-token]').content,
                    },
                    body: JSON.stringify(payload),
                });
                const result = await response.json();
                if (!response.ok)
                    throw Error(
                        response.status === 422
                            ? Object.values(result.errors || {})
                                  .flat()
                                  .join(' ')
                            : 'Gagal menyimpan rencana. Coba lagi.',
                    );
                saved = JSON.stringify(settings());
                if (embedded) notify('saved', result.id);
                else location.href = path(result.id);
            } catch (error) {
                msg.textContent = error.message;
                submit.disabled = false;
                submit.textContent = 'Simpan salinan';
            }
        };
    };
    const launch = {
        rekomendasi: () => $('recommendMap').click(),
        sppg: () => showSPPG(),
        prioritas: () => togglePlanPriority(true),
        alih: transferAudit,
        parameter: regionalSettings,
        bobot: openWeights,
        '3t': openRemote,
        layanan: serviceAudit,
        akses: inspectSchoolAccess,
        jarak: showClosePairs,
        pasokan: openCentrals,
        tarif: () => $('editFreight')?.click(),
        hub: gapList,
        konsolidasi: directList,
    };
    const code = new URLSearchParams(location.search).get('lokasi');
    if (!location.hash && page === 'map' && code && /^(?:[SBK]\d+|\d{8})$/.test(code)) {
        if (/^S/.test(code) && !run.facilities.some((u) => u.code === code && regionMatch(u))) {
            geoKab = geoKec = '';
            $('kabZoom').value = '';
            regionalOptions();
            changeRegion();
        }
        if (/^S\d+$/.test(code)) showSPPG();
        if (/^\d{8}$/.test(code)) $('schoolsTab').click();
        $('search').value = code;
        listFinalMap();
        const entries = resultMap.directory;
        const entry =
            entries.find((e) => e.point?.code === code || e.label.startsWith(code + ' · ')) || entries[0];
        if (entry) entry.open();
        else if (/^\d{8}$/.test(code) && d.schools.some((s) => s.id === code)) regionalDetail(code);
    }
    if (embedded) {
        // Keep the React route and map alive. The standalone shell remains available without WebGL.
        if (workspace.tool === 'anggaran') {
            document.body.classList.add('freightOnly');
            const list = $('territoryCosts');
            if (list) list.open = true;
        }
        if (['wilayah', 'data', 'rekomendasi', 'anggaran'].includes(workspace.tool)) {
            document.body.classList.add('toolHasList');
        }
        const initialPage = page;
        let initialTarget;
        const noteTarget = () => [page, geoFocus, resultMap, geoPair];
        const hide = () => notify('close');
        const save = () => $('planLibrary').click();
        if (workspace.tool === 'peta' && code) {
            // The main map already knows the selected kitchen and its schools.
            const networkButton = $('modal').querySelector('[data-plan-network], #centralMap');
            if (networkButton) {
                networkButton.addEventListener(
                    'click',
                    (e) => {
                        e.stopImmediatePropagation();
                        notify('network');
                    },
                    { capture: true },
                );
            }
        }
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !$dlg.open) hide();
        });
        $dlg.addEventListener('close', () => {
            if ($dlg.open) return;
            if (changed()) {
                notify('changed');
                if ($('planForm')) {
                    // Keep the draft visible if the user declines to discard it.
                    $dlg.showModal();
                    hide();
                } else save();
                return;
            }
            // A tool may close its dialog to show a route or comparison in its own local map.
            if (initialTarget && noteTarget().some((v, i) => v !== initialTarget[i])) return;
            if (
                !['anggaran', 'wilayah', 'data', 'rekomendasi'].includes(workspace.tool) &&
                page === initialPage
            )
                hide();
        });
        // Initiate the potentially lengthy 3T search with its own progress indicator.
        if (!location.hash && workspace.tool === '3t') launch['3t']();
        Promise.resolve(!location.hash && workspace.tool !== '3t' && launch[workspace.tool]?.()).then(
            () => {
                initialTarget = noteTarget();
                notify('ready');
            },
        );
    } else if (!location.hash && launch[workspace.tool]) launch[workspace.tool]();
})();
