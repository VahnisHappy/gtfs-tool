import { useState } from "react";
import { gtfsApi } from "../../services/api";

export default function ExportGTFSContent() {
    const [exporting, setExporting] = useState(false);
    
    const handleExport = async () => {
            setExporting(true);
            try {
                await gtfsApi.exportZip();
            } catch (err) {
                console.error('Export failed:', err);
                alert('Failed to export GTFS. Please try again.');
            } finally {
                setExporting(false);
            }
        };

    return (
        <div className="p-3 border-line">
                <button
                    onClick={handleExport}
                    disabled={exporting}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-hover active:bg-primary-hover rounded-lg transition-colors disabled:bg-primary/50 disabled:cursor-not-allowed"
                >
                    {exporting ? 'exporting...' : 'export GTFS'}
                </button>
            </div>
    )
}