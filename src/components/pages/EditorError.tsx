import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import MapFailed from '../molecules/MapFailed';

/** The editor route's errorElement: an error outside the map's own boundary */
export default function EditorError() {
    const error = useRouteError();
    useEffect(() => {
        console.error('The editor failed:', error);
    }, [error]);
    return (
        <div className="h-screen">
            <MapFailed what="the editor" />
        </div>
    );
}
