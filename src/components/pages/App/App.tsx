import './App.css'
import Map from '../../Map'
import { useSelector } from 'react-redux'
import type { RootState } from '../../../store'
import Content from '../Content'
import { useLoadStops } from '../../../services/useLoadStops'
import { useLoadRoutes } from '../../../services/useLoadRoutes'
import { useLoadCalendars } from '../../../services/useLoadCalendars'
import { useLoadTrips } from '../../../services/useLoadTrips'
import useDarkClass from '../../../hooks/useDarkClass'
import { DARK_MAP_STYLE } from '../../../data'

export default function App() {
  // Load stops, routes, calendars, and trips from backend on app initialization
  useLoadStops();
  useLoadRoutes();
  useLoadCalendars();
  useLoadTrips();

  // The dark map style switches the editor to its dark theme (the dashboard stays light)
  const mapStyle = useSelector((state: RootState) => state.mapState.mapStyle);
  useDarkClass(mapStyle === DARK_MAP_STYLE);

  // The map fills the screen; the editor panel (Content) and the detail panels float over it
  return (
    <div className="relative h-screen overflow-hidden">
      <div className="absolute inset-0 flex">
        <Map/>
      </div>
      <Content />
    </div>
  )
}
