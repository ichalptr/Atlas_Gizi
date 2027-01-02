<a href="#main" class="skip">Lewati ke konten</a>
<div class="app">
<header class="appbar">
<button id="shellMenu" type="button" aria-controls="mainNav" aria-expanded="false" aria-label="Buka navigasi" title="Buka navigasi"><i data-i="menu"></i></button>
<button class="identity" id="brandHome" aria-label="Atlas Gizi, buka peta">
<svg width="38" height="40" viewBox="0 0 40 42" aria-hidden="true"><path fill="#1956eb" d="M2 10 14 4v29L2 39Z"/><path fill="#739aff" d="M14 4 26 10v29l-12-6Z"/><path fill="#1c5af2" d="M26 10 38 4v29l-12 6Z"/><path d="M20 29S9 19 9 13a11 11 0 1 1 22 0c0 6-11 16-11 16" stroke="#fff" stroke-width="2.5" fill="#154add"/><circle cx="20" cy="13" r="4" fill="white"/></svg>
<span>Atlas <em>Gizi</em></span></button>
<span class="shell-region">Nusa Tenggara Timur</span>
<nav id="mainNav" aria-label="Navigasi utama">
<button data-page="map" class="nav active"><i data-i="map"></i><span>Peta<span class="long"> distribusi</span></span></button>
<button data-page="analysis" class="nav"><i data-i="chart"></i><span>Analisis<span class="long"> lokasi</span></span></button>
<button data-page="budget" class="nav"><i data-i="wallet"></i><span>Anggaran</span></button>
<button data-page="province" class="nav"><i data-i="grid"></i><span>Ikhtisar<span class="long"> NTT</span></span></button>
<button data-page="sources" class="nav"><i data-i="database"></i><span>Sumber<span class="long"> data</span></span></button>
</nav>
<div class="tools">
<button type="button" id="planLibrary" class="smallbtn" title="Terapkan perubahan" aria-label="Terapkan perubahan"><i data-i="grid"></i><span>Terapkan</span></button>
<button id="settings" class="smallbtn" title="Pengaturan simulasi" aria-label="Pengaturan simulasi" aria-expanded="false"><i data-i="adjust"></i><span>Pengaturan</span></button>

<button id="exportMenu" class="primary" title="Ekspor data" aria-label="Ekspor data"><i data-i="download"></i><span>Ekspor</span></button>
</div></header>
<main id="main" tabindex="-1">
<div class="headline"><div><div class="eyebrow">ATLAS GIZI &nbsp; / &nbsp; NUSA TENGGARA TIMUR</div><h1 id="pageTitle"></h1><p id="subtitle"></p></div><button id="topAction" class="primary"></button></div>
<div class="workspace">
<section id="bar" class="scope"><div class="area"><span id="filterTitle">Peta distribusi</span><button id="resetRegion" class="action" hidden>Reset</button></div>
<div class="filters"><label id="kabBox"><select aria-label="Kabupaten atau kota" id="kabZoom"></select><i data-i="chev"></i></label><label id="kecBox"><select aria-label="Fokus kecamatan" id="kecZoom"></select><i data-i="chev"></i></label></div><span id="scopeNote" hidden></span></section>
<section id="options" hidden><div class="pop-head">Pengaturan simulasi<button class="close" data-dismiss="options" aria-label="Tutup pengaturan"><i data-i="close"></i></button></div><div id="autoBar" hidden></div></section>
<div id="mapPage">
<section class="directory" aria-label="Direktori lokasi">
<div class="dir-heading"><h2>Direktori lokasi</h2><span id="dirCount" role="status"></span><button class="close" id="dirClose" aria-label="Tutup direktori"><i data-i="close"></i></button></div>
<label class="search"><i data-i="search"></i><input type="search" id="search" placeholder="Cari klaster, sekolah, atau desa" aria-label="Cari nama sekolah, SPPG, desa atau NPSN"><kbd>/</kbd></label>
<div class="tabs"><button id="clusterTab" hidden>Klaster</button><button id="schoolsTab">Sekolah</button><button id="unitsTab">SPPG</button></div>
<div id="directoryList" class="directory-list"></div>
<div class="dir-footer"><i data-i="info"></i><span id="listStatus"></span><button id="recommendMap" class="action" aria-pressed="false" title="Kajian SPPG dan hub pasok">Kajian</button><button id="orderResults" aria-label="Urutan direktori" title="Ubah urutan"><i data-i="sort"></i><span>Urutan</span></button></div>
</section>
<div class="map-card">
<div id="metrics" class="metrics"></div>
<div class="mapbox"><div id="map" aria-label="Peta interaktif sekolah dan dapur"></div>
<div class="mapTools">
<div class="mode"><button id="distribution" aria-pressed="true"><i data-i="map"></i>Distribusi</button><button id="priorityMap" aria-pressed="false"><i data-i="radar"></i>Prioritas</button></div>
<div class="mode"><button id="layers" aria-label="Lapisan" aria-expanded="false"><i data-i="layers"></i>Lapisan<i data-i="chev"></i></button></div></div>
<div class="layer-menu" hidden id="layerMenu"></div>
<button id="fold" title="Ciutkan direktori" aria-label="Ciutkan direktori"><i data-i="chev"></i></button>
<div class="compass" title="Utara">N<svg viewBox="0 0 20 25"><path fill="#183050" d="M10 0 1 23l9-6Z"/><path fill="#7591b5" d="M10 0 19 23l-9-6Z"/></svg></div>
<div id="pointPeek" role="tooltip" hidden></div><div id="resultBar" hidden></div><div id="pairCard" hidden></div><div id="mapInfo"><div id="legend" class="legend"></div><button id="moreInfo" aria-label="Keterangan peta" title="Keterangan peta" aria-expanded="false"><i data-i="info"></i></button></div>
<div id="notes" hidden><div class="pop-head">Keterangan peta<button class="close" data-dismiss="notes" aria-label="Tutup keterangan"><i data-i="close"></i></button></div><div id="mapSub"></div><div id="roadLegend"></div></div>
<button id="exitFocus" hidden>Kembali</button><button id="dirOpen"><i data-i="search"></i> Direktori lokasi <i data-i="chev"></i></button>
</div></div>
</div>
<div id="provincePage" hidden></div><div id="analysisPage" hidden></div><div id="budgetPage" hidden></div><div id="sourcesPage" hidden></div>
</div></main></div>
<dialog id="dlg"><div id="modal"></div></dialog><div id="toast" role="status"></div>
