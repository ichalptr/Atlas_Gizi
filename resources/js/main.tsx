import '@fontsource-variable/ibm-plex-sans';
import '@carbon/styles/css/styles.min.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import './workspace.css';
import './planning.css';
import { createRoot } from 'react-dom/client';
import { createInertiaApp } from '@inertiajs/react';
import Atlas from './Atlas';

createInertiaApp({
    resolve: () => Atlas,
    setup({ el, App, props }) {
        createRoot(el).render(<App {...props} />);
    },
    progress: { color: '#78a9ff', showSpinner: false },
});
import './studio.css';
import './atlas-ui.css';
import './interactions.css';
import './measurement/measure.css';
import './interface.css';
