<!doctype html>
<html lang="id" data-design="carbon" @if(request()->boolean('panel')) data-panel @endif>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="theme-color" content="#161616">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>Kajian · Atlas Gizi</title>
    <link rel="stylesheet" href="{{ $assets['atlas.css'] }}">
    <link rel="license" href="{{ $assets['licenses.txt'] }}">
    <script>const workspace = {{ Illuminate\Support\Js::from($state) }};</script>
    @foreach (($state['editor'] ? ['atlas.js'] : ['leaflet.js','network.js','atlas.js']) as $file)
        <script defer src="{{ $assets[$file] }}"></script>
    @endforeach
</head>
<body data-starting>
    <svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute">
        <defs>@include('studies.icons')</defs>
    </svg>
    <div id="startup" role="status" aria-label="Memuat Atlas Gizi"><span>Menyiapkan kajian NTT…</span></div>
    <noscript>Aktifkan JavaScript untuk membuka Atlas Gizi.</noscript>
    <script>
        addEventListener('DOMContentLoaded', () => {
            const status = document.getElementById('startup');
            if (status) status.innerHTML = 'Kajian gagal dimuat. <a href="/peta?plan={{ $state['id'] }}">Kembali ke peta</a>';
        });
    </script>
    @include('studies.workspace')
</body>
</html>
