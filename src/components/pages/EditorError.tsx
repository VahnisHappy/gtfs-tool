import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import SectionFailed from '../molecules/SectionFailed';

/** The editor route's errorElement: an error outside the map's and panels' own boundaries, as a compact notice */
export default function EditorError() {
    const error = useRouteError();
    useEffect(() => {
        console.error('The editor failed:', error);
    }, [error]);
    return <SectionFailed what="the editor" placement="page" />;
}
