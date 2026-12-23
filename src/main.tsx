import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css';
import store from "./store";
import {Provider} from "react-redux";
import {createHashRouter, RouterProvider} from "react-router-dom";
import routes from "./routes";
import AuthProvider from "./components/organisms/AuthProvider";


const root = ReactDOM.createRoot(document.getElementById('root')!);

// Development only: the planner's UI states (src/dev), before the router and auth, so it needs no
// login and calls no API. import.meta.env.DEV is false in a production build, which drops this
// branch and the page with it.
const DEV_PLANNER_STATES = '#/dev/planner-states';
if (import.meta.env.DEV && location.hash.startsWith(DEV_PLANNER_STATES)) {
    import('./dev/PlannerStatesPreview').then(({ default: PlannerStatesPreview }) => {
        root.render(<React.StrictMode><PlannerStatesPreview /></React.StrictMode>);
    });
    // Leaving the page (or coming to it from the app) reloads into the right tree
    window.addEventListener('hashchange', () => location.reload());
} else {
    if (import.meta.env.DEV) {
        window.addEventListener('hashchange', () => { if (location.hash.startsWith(DEV_PLANNER_STATES)) location.reload(); });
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
