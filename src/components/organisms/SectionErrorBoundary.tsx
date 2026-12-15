import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import SectionFailed from '../molecules/SectionFailed';
import type { SectionFailedPlacement } from '../molecules/SectionFailed';

type Props = {
    /** What failed, for the notice and the console: "the map", "the stops tab" */
    what: string;
    placement: SectionFailedPlacement;
    /** A change (another tab, another open item) tries the section again */
    resetKey?: string;
    children: ReactNode;
};

/**
 * Catches an error thrown while rendering one part of the editor (the map,
 * the left panel, the right panel) and shows a small "… failed to load"
 * notice with a reload button there, so the other parts stay usable. The
 * error is logged to the console. Errors in event handlers (map events,
 * clicks) aren't caught by React; those handlers catch their own.
 */
type State = { failed: boolean, resetKey: string | undefined };

export default class SectionErrorBoundary extends Component<Props, State> {
    state: State = { failed: false, resetKey: this.props.resetKey };

    static getDerivedStateFromError(): Partial<State> {
        return { failed: true };
    }

    static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
        return props.resetKey !== state.resetKey ? { failed: false, resetKey: props.resetKey } : null;
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error(`${this.props.what} failed:`, error, info.componentStack);
    }

    render() {
        return this.state.failed
            ? <SectionFailed what={this.props.what} placement={this.props.placement} />
            : this.props.children;
    }
}
