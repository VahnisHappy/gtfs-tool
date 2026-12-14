import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import AreaDrawLayer from './AreaDrawLayer';

/** The planner's custom scan area */
export default function PolygonDraw() {
    const polygonVertices = useSelector((state: RootState) => state.appState.polygonVertices);
    const polygonClosed = useSelector((state: RootState) => state.appState.polygonClosed);
    return <AreaDrawLayer id="polygon" vertices={polygonVertices} closed={polygonClosed} />;
}
