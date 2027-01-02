const networkEditor = workspace.editor;
const automaticFreight = (log) => log && ({ ...log, mode: 'auto', plusRoad: false });

function networkPriorityRows() {
    return workspace.network.sites.map((r) => ({
        ...r, n: r.pupils, chosen: r.members, reachable: true,
        host: { id: r.hostId ?? r.code, name: r.name }, district: r.kec,
        nearestSPPG: r.priorityDistance == null ? null : { dist: r.priorityDistance },
    }));
}

function networkConfig(config) {
    const { defaults, max, capacities } = workspace.policy;
    const next = { ...defaults };
    for (const [k, limit] of Object.entries(max)) next[k] = Math.min(config[k] ?? defaults[k], limit);
    if (capacities.includes(config.centralCapacity)) next.centralCapacity = config.centralCapacity;
    return next;
}

function networkParameters() {
    const { defaults, max, reserved, capacities } = workspace.policy;
    const c = networkConfig(d.config);
    const field = (key, label, step = 0.1) =>
        input(key, label, c[key], `type="number" min="${step}" max="${max[key]}" step="${step}" required`);
    openModal('Perencanaan NTT', 'Parameter klaster', `
        <form id="nttForm">
        <div class="capacity-note"><b>Kapasitas produksi harian</b>
        <p>Setiap SPPG menyisihkan ${fmt(reserved)} porsi untuk kelompok lain. Layanan langsung dan pasokan satelit berbagi sisa kapasitas. Satu satelit melayani maksimal 600 murid.</p></div>
        <div class="formgrid">
        <label class="fld">Kapasitas SPPG per hari<select name="centralCapacity">
        ${capacities.map(n => `<option value="${n}" ${c.centralCapacity === n ? 'selected' : ''}>${fmt(n)} total · ${fmt(n - reserved)} sekolah</option>`).join('')}
        </select></label>
        ${field('direct','Radius langsung SPPG (km)')}
        ${field('radius','Radius satelit (km)')}
        ${field('supplyMax','Jarak pasokan maksimal (km)')}
        ${field('estimate','Murid per SD tanpa data',1)}
        <p class="wide details">Radius maksimal ${max.direct} km, perjalanan maksimal 20 menit. Indeks pasokan tersedia hingga ${max.supplyMax} km. Estimasi murid hanya untuk sasaran yang masih perlu dikonfirmasi.</p>
        </div><div class="modal-actions"><button type="button" class="ghost" id="restoreGeo">Nilai awal</button>
        <button class="primary" type="submit">Hitung ulang</button></div></form>`);
    const form = $('nttForm');
    $('restoreGeo').onclick = () => {
        for (const [key, value] of Object.entries(defaults)) form.elements[key].value = value;
    };
    form.onsubmit = (event) => {
        event.preventDefault();
        const config = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, Number(value)]));
        d.config = { ...d.config, ...config };
        $dlg.close();
        if (!networkEditor) {
            planStorage.setItem(geoKey, JSON.stringify({ ...d.config, compact: undefined, omitPending: false }));
            geoFocus = '';
            d = regionalData(d.original, d.config);
            run = locationPlan(d,budgetOptions,weights,DB.freightAccess,getRoads());
            renderRegional();
        }
    };
}

// Resolve the exact scope of the current projection before opening an editor.
function tariffScope(regions, kab, district) {
    if (!kab && !district) return { kab: '', district: '' };
    const matches = Object.keys(regions).filter(
        (name) => (!kab || name === kab) && (!district || regions[name].includes(district)),
    );
    return matches.length === 1 ? { kab: matches[0], district } : null;
}

function unknownTariffScope() {
    openModal('Tarif wilayah', 'Periksa wilayah',
            '<p>Kecamatan tidak ditemukan atau memiliki lebih dari satu kabupaten. Pilih kabupaten dan kecamatan yang sesuai untuk mengubah tarif.</p>' +
            '<button class="ghost" type="button" data-close>Kembali</button>');
}
function networkTariff(kab, district, opt, apply) {
    const scope = tariffScope(workspace.network.regions, kab, district);
    if (!scope) return unknownTariffScope();
    const sites = workspace.network.sites.filter((r) =>
        (!scope.kab || scope.kab === r.kab) && (!district || district === r.kec));
    const rows = sites.filter((r) => r.type === 'sat').map((r) => ({
        site: { kab: r.kab, district: r.kec },
        n: r.pupils,
        route: { mode: r.water ? 'sea' : 'road', plusRoad: !!r.water },
    }));
    const directCost = sites.filter((r) => r.type === 'sppg').length * opt.hub;
    freightEditor({ ...scope, rows, directCost }, opt, apply);
}
