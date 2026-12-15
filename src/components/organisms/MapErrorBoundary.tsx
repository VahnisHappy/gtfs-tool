import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import MapFailed from '../molecules/MapFailed';

/**
 * Catches an error thrown while rendering the map (or in its effects) and
 * shows a small "the map failed to load" notice with a reload button, so the
 * rest of the editor stays up. The error is logged to the console.
 */
export default class MapErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error('The map failed:', error, info.componentStack);
    }

    render() {
        return this.state.failed ? <MapFailed /> : this.props.children;
    }
}
