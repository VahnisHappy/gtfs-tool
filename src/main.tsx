import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css';
import store from "./store";
import {Provider} from "react-redux";
import {createHashRouter, RouterProvider} from "react-router-dom";
import routes from "./routes";
import AuthProvider from "./components/organisms/AuthProvider";


const root = ReactDOM.createRoot(document.getElementById('root')!);

// Development only: the UI gallery (src/dev), before the router and auth, so it needs no
// login and calls no API. import.meta.env.DEV is false in a production build, which drops this
// branch and the page with it.
const DEV_UI_STATES = '#/dev/ui-states';
if (import.meta.env.DEV && location.hash.startsWith(DEV_UI_STATES)) {
    import('./dev/UiStatesPreview').then(({ default: UiStatesPreview }) => {
        root.render(<React.StrictMode><UiStatesPreview /></React.StrictMode>);
    });
    // Leaving the page reloads into the app (its own links, ?c= and ?g=, stay on the page)
    window.addEventListener('hashchange', () => { if (!location.hash.startsWith(DEV_UI_STATES)) location.reload(); });
} else {
    if (import.meta.env.DEV) {
        window.addEventListener('hashchange', () => { if (location.hash.startsWith(DEV_UI_STATES)) location.reload(); });
    }
    renderApp();
}

function renderApp() {
    const router = createHashRouter(routes);
    root.render(
        <React.StrictMode>
            <Provider store={store}>
                <AuthProvider>
                    <RouterProvider router={router}/>
                </AuthProvider>
            </Provider>
        </React.StrictMode>,
    )
}
