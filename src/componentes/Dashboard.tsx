import React, { useState, useEffect } from 'react';
import type { ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLogout } from '../api/aut.api';
import authFetch from '../api/authFetch';
import { Trash2, Download, Trash, BarChart3, HelpCircle, Activity, ChevronRight, Upload } from 'lucide-react';

// 1. Define the type contract for form telemetry inputs
interface WellboreTelemetry {
  x: number;
  y: number;
  z: number;
  measuredDepth: number;
  gammaRay: number;
}

// 2. Define the telemetry logs history structure
interface PredictionHistoryRecord {
  id: number;
  timestamp: string;
  measuredDepth: number;
  gammaRay: number;
  z: number;
  x: number;
  y: number;
  tvt: number;
}

export default function Dashboard(): React.JSX.Element {
  const navigate = useNavigate();
  const logoutMutation = useLogout();

  // Tab State: prediction or analyses
  const [activeTab, setActiveTab] = useState<'prediction' | 'analyses'>('prediction');

  const handleLogout = () => {
    logoutMutation.mutate(undefined, {
      onSuccess: () => {
        navigate('/');
      }
    });
  };

  // Strongly typed state definitions
  const [inputs, setInputs] = useState<WellboreTelemetry>({
    x: 1450.0,
    y: 820.0,
    z: -4200.0,
    measuredDepth: 5100.0,
    gammaRay: 115.4
  });
  const [prediction, setPrediction] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // History logs loaded from database
  const [history, setHistory] = useState<PredictionHistoryRecord[]>([]);

  // Load prediction logs from the PostgreSQL backend
  const fetchHistory = async () => {
    try {
      const res = await authFetch.get('/geosteering/predictions');
      const dbLogs = res.data.map((r: any) => ({
        id: r.id,
        timestamp: new Date(r.timestamp).toLocaleString(),
        measuredDepth: r.measuredDepth,
        gammaRay: r.gammaRay,
        z: r.z,
        x: r.x,
        y: r.y,
        tvt: r.tvt
      }));
      setHistory(dbLogs);
    } catch (err) {
      console.error("Failed to load geosteering logs:", err);
    }
  };

  // Fetch history logs upon component mount
  useEffect(() => {
    fetchHistory();
  }, []);

  // Strongly typed event handler for input variations
  const handleChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const value = parseFloat(e.target.value);
    setInputs({ 
      ...inputs, 
      [e.target.name]: isNaN(value) ? 0 : value 
    });
  };

  // Asynchronous logic handling API network layer
  const handlePredict = async (): Promise<void> => {
    setLoading(true);
    try {
      const response = await authFetch.post('/geosteering/predict', inputs);
      
      if (response.data.status === 'SUCCESS' && response.data.tvt !== undefined) {
        setPrediction(response.data.tvt);
        fetchHistory(); // Reload history logs from DB
      } else {
        alert("Error executing pipeline: " + (response.data.message || "Unknown error"));
      }
    } catch (err) {
      console.error("Network communication error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Parse CSV file and run batch prediction
  const handleCSVUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const text = e.target?.result as string;
      if (!text) return;

      const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        alert("Empty or invalid CSV file.");
        return;
      }

      // Detect header index
      const headers = lines[0].toLowerCase().split(',').map(h => h.trim().replace(/['"]+/g, ''));
      const mdIdx = headers.findIndex(h => h.includes('md') || h.includes('depth') || h.includes('measured'));
      const grIdx = headers.findIndex(h => h.includes('gr') || h.includes('gamma') || h.includes('ray'));
      const zIdx = headers.findIndex(h => h.includes('z') || h.includes('tvd') || h.includes('true'));
      const xIdx = headers.findIndex(h => h === 'x' || h.includes('coordx') || h.includes('easting'));
      const yIdx = headers.findIndex(h => h === 'y' || h.includes('coordy') || h.includes('northing'));

      if (mdIdx === -1 || grIdx === -1 || zIdx === -1) {
        alert("CSV must contain columns for Measured Depth (MD), Gamma Ray (GR), and True Vertical Depth (Z).");
        return;
      }

      const batchRequests: WellboreTelemetry[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map(c => c.trim().replace(/['"]+/g, ''));
        const md = parseFloat(cols[mdIdx]);
        const gr = parseFloat(cols[grIdx]);
        const z = parseFloat(cols[zIdx]);
        const x = xIdx !== -1 ? parseFloat(cols[xIdx]) : 1450.0;
        const y = yIdx !== -1 ? parseFloat(cols[yIdx]) : 820.0;

        if (!isNaN(md) && !isNaN(gr) && !isNaN(z)) {
          batchRequests.push({
            measuredDepth: md,
            gammaRay: gr,
            z: z,
            x: isNaN(x) ? 1450.0 : x,
            y: isNaN(y) ? 820.0 : y
          });
        }
      }

      if (batchRequests.length === 0) {
        alert("No valid records found in CSV.");
        return;
      }

      setLoading(true);
      try {
        const res = await authFetch.post('/geosteering/batch-predict', batchRequests);
        if (res.data.status === 'SUCCESS') {
          fetchHistory();
          alert(`Successfully uploaded and predicted ${batchRequests.length} logs!`);
        } else {
          alert("Error running batch predictions: " + (res.data.message || "Unknown error"));
        }
      } catch (err) {
        console.error("Batch upload failed:", err);
        alert("Batch upload failed.");
      } finally {
        setLoading(false);
      }
    };
    reader.readAsText(file);
  };

  // Parse LAS file and run batch prediction
  const handleLASUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const text = e.target?.result as string;
      if (!text) return;

      const lines = text.split('\n').map(l => l.trim());
      
      let dataStartIdx = -1;
      let curveStartIdx = -1;
      
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toUpperCase().startsWith('~C')) {
          curveStartIdx = i;
        } else if (lines[i].toUpperCase().startsWith('~A')) {
          dataStartIdx = i;
          break;
        }
      }

      if (dataStartIdx === -1) {
        alert("Invalid LAS file: Cannot find ASCII Log Data (~A) section.");
        return;
      }

      const curves: string[] = [];
      if (curveStartIdx !== -1) {
        for (let i = curveStartIdx + 1; i < dataStartIdx; i++) {
          const line = lines[i];
          if (line.startsWith('~') || line.startsWith('#')) continue;
          const parts = line.split('.');
          if (parts.length > 0) {
            curves.push(parts[0].trim().toUpperCase());
          }
        }
      }

      if (curves.length === 0) {
        curves.push("DEPT", "GR", "Z", "X", "Y");
      }

      const mdIdx = curves.findIndex(c => c.startsWith('DEPT') || c.startsWith('MD') || c.startsWith('DEPTH'));
      const grIdx = curves.findIndex(c => c.startsWith('GR') || c.startsWith('GAMMA'));
      const zIdx = curves.findIndex(c => c.startsWith('Z') || c.startsWith('TVD'));
      const xIdx = curves.findIndex(c => c.startsWith('X') || c.startsWith('EAST'));
      const yIdx = curves.findIndex(c => c.startsWith('Y') || c.startsWith('NORTH'));

      const batchRequests: WellboreTelemetry[] = [];

      for (let i = dataStartIdx + 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line || line.startsWith('#') || line.startsWith('~')) continue;
        
        const cols = line.split(/\s+/).filter(Boolean);
        if (cols.length === 0) continue;

        const md = mdIdx !== -1 && mdIdx < cols.length ? parseFloat(cols[mdIdx]) : NaN;
        const gr = grIdx !== -1 && grIdx < cols.length ? parseFloat(cols[grIdx]) : NaN;
        const z = zIdx !== -1 && zIdx < cols.length ? parseFloat(cols[zIdx]) : md * -0.8; 
        const x = xIdx !== -1 && xIdx < cols.length ? parseFloat(cols[xIdx]) : 1450.0;
        const y = yIdx !== -1 && yIdx < cols.length ? parseFloat(cols[yIdx]) : 820.0;

        if (!isNaN(md) && !isNaN(gr)) {
          batchRequests.push({
            measuredDepth: md,
            gammaRay: gr,
            z: isNaN(z) ? -0.8 * md : z,
            x: isNaN(x) ? 1450.0 : x,
            y: isNaN(y) ? 820.0 : y
          });
        }
      }

      if (batchRequests.length === 0) {
        alert("No valid log data records found in LAS ~A block.");
        return;
      }

      setLoading(true);
      try {
        const res = await authFetch.post('/geosteering/batch-predict', batchRequests);
        if (res.data.status === 'SUCCESS') {
          fetchHistory();
          alert(`Successfully uploaded and batch-predicted ${batchRequests.length} well logs from LAS file!`);
        } else {
          alert("Error running batch predictions: " + (res.data.message || "Unknown error"));
        }
      } catch (err) {
        console.error("LAS processing failed:", err);
        alert("Failed to process batch predictions.");
      } finally {
        setLoading(false);
      }
    };
    reader.readAsText(file);
  };

  // Delete a specific prediction log record
  const deleteRecord = async (id: number) => {
    try {
      await authFetch.delete(`/geosteering/predictions/${id}`);
      fetchHistory();
    } catch (err) {
      console.error("Failed to delete log:", err);
    }
  };

  // Reset/Clear all prediction logs
  const clearHistory = async () => {
    if (window.confirm("Are you sure you want to clear all logged geosteering analyses?")) {
      try {
        await authFetch.delete('/geosteering/predictions');
        setHistory([]);
      } catch (err) {
        console.error("Failed to clear logs:", err);
      }
    }
  };

  // Export logs history as a CSV file
  const exportToCSV = () => {
    if (history.length === 0) return;
    const headers = ["Timestamp", "MD (ft)", "Gamma Ray (API)", "Z (ft)", "X (ft)", "Y (ft)", "Predicted TVT (ft)"];
    const rows = history.map(r => [
      `"${r.timestamp}"`,
      r.measuredDepth,
      r.gammaRay,
      r.z,
      r.x,
      r.y,
      r.tvt.toFixed(4)
    ]);
    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `wellbore_geosteering_analyses_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Summary Metrics calculations for analyses tab
  const totalRuns = history.length;
  const avgTvt = totalRuns > 0 ? history.reduce((sum, r) => sum + r.tvt, 0) / totalRuns : 0;
  const avgGr = totalRuns > 0 ? history.reduce((sum, r) => sum + r.gammaRay, 0) / totalRuns : 0;
  
  const mds = history.map(r => r.measuredDepth);
  const minMd = mds.length > 0 ? Math.min(...mds) : 0;
  const maxMd = mds.length > 0 ? Math.max(...mds) : 0;

  // Sorted history for plotting lines
  const sortedHistory = [...history].sort((a, b) => a.measuredDepth - b.measuredDepth);

  // SVG Scalers helper variables
  const tvts = sortedHistory.map(r => r.tvt);
  const grs = sortedHistory.map(r => r.gammaRay);
  const zVals = sortedHistory.map(r => r.z);
  const zTops = sortedHistory.map(r => r.z + r.tvt / 2);
  const zBots = sortedHistory.map(r => r.z - r.tvt / 2);

  const minTvtVal = tvts.length > 0 ? Math.min(...tvts) : 0;
  const maxTvtVal = tvts.length > 0 ? Math.max(...tvts) : 0;
  const minGrVal = grs.length > 0 ? Math.min(...grs) : 0;
  const maxGrVal = grs.length > 0 ? Math.max(...grs) : 0;

  const minPlotZ = sortedHistory.length > 0 ? Math.min(...zVals, ...zBots) - 50 : -4500;
  const maxPlotZ = sortedHistory.length > 0 ? Math.max(...zVals, ...zTops) + 50 : -3500;

  const mdRange = (maxMd - minMd) || 1;
  const tvtRange = (maxTvtVal - minTvtVal) || 1;
  const grRange = (maxGrVal - minGrVal) || 1;
  const zPlotRange = (maxPlotZ - minPlotZ) || 1;

  // TVT vs MD points list (X = MD, Y = TVT)
  const getTvtPoints = () => {
    if (sortedHistory.length < 1) return '';
    if (sortedHistory.length === 1) {
      const x = 50 + 205;
      const y = 20 + 85;
      return `${x},${y}`;
    }
    return sortedHistory.map(r => {
      const x = 50 + ((r.measuredDepth - minMd) / mdRange) * 410;
      const y = 190 - ((r.tvt - minTvtVal) / tvtRange) * 150; 
      return `${x},${y}`;
    }).join(' ');
  };

  // TVT Shaded Area under the line path
  const getTvtAreaPoints = () => {
    if (sortedHistory.length < 1) return '';
    const points = getTvtPoints();
    const lastX = 50 + ((sortedHistory[sortedHistory.length - 1].measuredDepth - minMd) / mdRange) * 410;
    const firstX = 50;
    return `${firstX},190 ${points} ${lastX},190`;
  };

  // Gamma Ray Log Plot points list (X = Gamma Ray, Y = MD - Vertical depth logging)
  const getGrPoints = () => {
    if (sortedHistory.length < 1) return '';
    if (sortedHistory.length === 1) {
      const x = 50 + 205;
      const y = 20 + 85;
      return `${x},${y}`;
    }
    return sortedHistory.map(r => {
      const x = 50 + ((r.gammaRay - minGrVal) / grRange) * 410;
      const y = 20 + ((r.measuredDepth - minMd) / mdRange) * 150; 
      return `${x},${y}`;
    }).join(' ');
  };

  const getGrAreaPoints = () => {
    if (sortedHistory.length < 1) return '';
    const points = getGrPoints();
    const firstY = 20 + ((sortedHistory[0].measuredDepth - minMd) / mdRange) * 150;
    const lastY = 20 + ((sortedHistory[sortedHistory.length - 1].measuredDepth - minMd) / mdRange) * 150;
    return `50,${firstY} ${points} 50,${lastY}`;
  };

  // Shaded Reservoir Envelope Pay Zone (Polygon X = MD, Y = TVD bounds)
  const getPayZonePolygon = () => {
    if (sortedHistory.length < 2) return '';
    
    // Top boundary left-to-right
    const topPoints = sortedHistory.map(r => {
      const x = 50 + ((r.measuredDepth - minMd) / mdRange) * 730;
      const y = 190 - (((r.z + r.tvt / 2) - minPlotZ) / zPlotRange) * 150 + 20;
      return `${x},${y}`;
    });
    
    // Bottom boundary right-to-left
    const botPoints = [...sortedHistory].reverse().map(r => {
      const x = 50 + ((r.measuredDepth - minMd) / mdRange) * 730;
      const y = 190 - (((r.z - r.tvt / 2) - minPlotZ) / zPlotRange) * 150 + 20;
      return `${x},${y}`;
    });
    
    return [...topPoints, ...botPoints].join(' ');
  };

  // Helper logic for real-time steering alerts
  const getSteeringAlert = () => {
    if (prediction === null) return null;
    
    const gr = inputs.gammaRay;
    const tvt = prediction;

    if (gr > 110) {
      return {
        type: 'danger',
        title: 'Shale Boundary Alert (Formation Exit)',
        message: `High Gamma Ray log (${gr.toFixed(1)} API) indicates the wellbore has exited the sandstone reservoir. Adjust inclination toolface immediately to steer back into clean sandstone.`,
        guidance: 'Action: Steer UP or DOWN immediately based on boundary dip correlation.'
      };
    } else if (gr > 85) {
      return {
        type: 'warning',
        title: 'Boundary Proximity Warning',
        message: `Gamma Ray values are rising (${gr.toFixed(1)} API). Trajectory is approaching the reservoir shale structural roof or floor.`,
        guidance: 'Action: Correct wellbore inclination to re-center within payzone.'
      };
    } else if (tvt < 12) {
      return {
        type: 'warning',
        title: 'Thin Reservoir Corridor Warning',
        message: `Formation boundary thickness is thin (${tvt.toFixed(2)} ft). Exit danger is elevated.`,
        guidance: 'Action: Minimize steering adjustments (doglegs). Keep inclination aligned with layer dip.'
      };
    } else {
      return {
        type: 'success',
        title: 'Optimal Reservoir Payzone Steerage',
        message: `Wellbore is centered in high-quality sandstone reservoir (Gamma Ray: ${gr.toFixed(1)} API, TVT: ${tvt.toFixed(2)} ft).`,
        guidance: 'Action: Maintain current trajectory and drilling parameters.'
      };
    }
  };

  const alertData = getSteeringAlert();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* Navbar / Header Section */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 shadow-md flex justify-between items-center flex-wrap gap-4">
        <div className="flex items-center space-x-3">
          <span className="text-2xl">🌋</span>
          <h2 className="text-xl font-bold tracking-tight bg-gradient-to-r from-orange-400 to-amber-200 bg-clip-text text-transparent">
            ROGII Wellbore Stratigraphy & Geosteering Control
          </h2>
        </div>

        {/* Tab Controls */}
        <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800">
          <button
            onClick={() => setActiveTab('prediction')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-all duration-200 cursor-pointer ${
              activeTab === 'prediction'
                ? 'bg-orange-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🔮 Predictions
          </button>
          <button
            onClick={() => setActiveTab('analyses')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-all duration-200 cursor-pointer ${
              activeTab === 'analyses'
                ? 'bg-orange-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📊 Analyses
          </button>
        </div>

        <button
          onClick={handleLogout}
          className="px-4 py-2 bg-slate-855 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg text-sm transition-colors border border-slate-700 cursor-pointer"
        >
          Sign Out
        </button>
      </header>

      {/* Main Content View */}
      <main className="max-w-7xl mx-auto p-6">
        
        {activeTab === 'prediction' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
              {/* Form Inputs Panel Card */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center space-x-2 mb-6 border-b border-slate-800 pb-3">
                    <span className="text-slate-400">⚙️</span>
                    <h3 className="text-lg font-semibold text-slate-200">Live MWD Telemetry Feeds</h3>
                  </div>
                  
                  <div className="space-y-4">
                    {/* Input Field: Measured Depth */}
                    <div className="flex flex-col space-y-1.5">
                      <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                        Measured Depth (MD - ft)
                      </label>
                      <input 
                        type="number" 
                        name="measuredDepth" 
                        value={inputs.measuredDepth} 
                        onChange={handleChange} 
                        className="bg-slate-950 border border-slate-750 rounded-lg px-4 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                      />
                    </div>
                    
                    {/* Input Field: Gamma Ray */}
                    <div className="flex flex-col space-y-1.5">
                      <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                        Gamma Ray Log (GR - API)
                      </label>
                      <input 
                        type="number" 
                        name="gammaRay" 
                        value={inputs.gammaRay} 
                        onChange={handleChange} 
                        className="bg-slate-950 border border-slate-750 rounded-lg px-4 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                      />
                    </div>
                    
                    {/* Input Field: True Vertical Depth */}
                    <div className="flex flex-col space-y-1.5">
                      <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                        True Vertical Depth (Z - ft)
                      </label>
                      <input 
                        type="number" 
                        name="z" 
                        value={inputs.z} 
                        onChange={handleChange} 
                        className="bg-slate-950 border border-slate-750 rounded-lg px-4 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                      />
                    </div>
                  </div>
                </div>
                
                {/* Action Trigger Button */}
                <button 
                  onClick={handlePredict} 
                  disabled={loading}
                  className={`mt-8 w-full py-3 px-4 rounded-lg font-medium tracking-wide transition shadow-lg text-sm uppercase cursor-pointer
                    ${loading 
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700' 
                      : 'bg-orange-600 hover:bg-orange-500 text-white active:scale-[0.99]'
                    }`}
                >
                  {loading ? 'Evaluating Model Pipeline...' : 'Run Geology Prediction'}
                </button>
              </div>

              {/* Results Visual Display Panel */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl flex flex-col justify-center items-center min-h-[350px]">
                <div className="w-full border-b border-slate-800 pb-3 mb-6 flex items-center space-x-2 self-start">
                  <span className="text-slate-400">📊</span>
                  <h3 className="text-lg font-semibold text-slate-200">Pipeline Inference Target</h3>
                </div>
                
                {prediction !== null ? (
                  <div className="text-center space-y-3 w-full">
                    <div className="text-5xl font-extrabold text-orange-500 tracking-tight font-mono">
                      {prediction.toFixed(3)} <span className="text-2xl font-light text-slate-400">ft</span>
                    </div>
                    <p className="text-sm font-medium text-slate-300 uppercase tracking-wide">
                      Predicted True Vertical Thickness (TVT)
                    </p>
                    <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-950/50 border border-emerald-800/60 text-emerald-400 text-xs font-mono">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span>Inference Verified</span>
                    </div>

                    {/* Geosteering Guidance Alert Box */}
                    {alertData && (
                      <div className={`mt-6 p-4 rounded-xl border text-left flex flex-col space-y-2 text-xs transition-all mx-auto max-w-md ${
                        alertData.type === 'danger'
                          ? 'bg-rose-950/40 border-rose-800/80 text-rose-300'
                          : alertData.type === 'warning'
                          ? 'bg-amber-950/40 border-amber-800/80 text-amber-300'
                          : 'bg-emerald-950/40 border-emerald-800/80 text-emerald-300'
                      }`}>
                        <div className="font-bold uppercase tracking-wider flex items-center space-x-1.5">
                          <span>{alertData.type === 'danger' ? '🚨' : alertData.type === 'warning' ? '⚠️' : '✅'}</span>
                          <span>{alertData.title}</span>
                        </div>
                        <p className="leading-relaxed">{alertData.message}</p>
                        <div className="font-semibold text-[11px] underline tracking-wide">{alertData.guidance}</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center max-w-sm px-6">
                    <p className="text-sm text-slate-500 leading-relaxed">
                      Provide spatial trajectory metrics to evaluate the current structural boundary geology path.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Batch Log Uploader Tool */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl">
              <div className="flex items-center space-x-2 mb-4 border-b border-slate-800 pb-3">
                <span className="text-slate-400">📁</span>
                <h3 className="text-lg font-semibold text-slate-200">Batch Well Log Uploader</h3>
              </div>
              <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                Upload standard LAS (.las) or CSV well log files to run batch inference on the entire well profile. CSV files should contain headers for **Measured Depth (MD)**, **Gamma Ray (GR)**, and **True Vertical Depth (Z)**.
              </p>
              <div className="flex items-center space-x-3">
                <input 
                  type="file" 
                  accept=".las,.csv" 
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.name.endsWith('.las')) {
                        handleLASUpload(file);
                      } else {
                        handleCSVUpload(file);
                      }
                    }
                  }}
                  className="hidden" 
                  id="well-log-upload"
                />
                <label 
                  htmlFor="well-log-upload"
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-250 hover:text-white rounded-lg text-xs font-semibold cursor-pointer border border-slate-700 flex items-center gap-1.5 transition"
                >
                  <Upload className="w-4 h-4" /> Select Well Log File
                </label>
              </div>
            </div>
          </div>
        ) : (
          /* Analyses Tab Content */
          <div className="space-y-6 animate-fade-in">
            {/* 1. Summary Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card: Total Logged Runs */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-md flex items-center space-x-4">
                <div className="bg-orange-500/10 text-orange-400 p-3 rounded-lg">
                  <BarChart3 className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Logged Runs</div>
                  <div className="text-2xl font-bold font-mono text-slate-100">{totalRuns}</div>
                </div>
              </div>

              {/* Card: Average TVT */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-md flex items-center space-x-4">
                <div className="bg-emerald-500/10 text-emerald-400 p-3 rounded-lg">
                  <Activity className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Avg TVT</div>
                  <div className="text-2xl font-bold font-mono text-slate-100">{avgTvt.toFixed(2)} <span className="text-sm font-normal text-slate-450">ft</span></div>
                </div>
              </div>

              {/* Card: Average Gamma Ray */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-md flex items-center space-x-4">
                <div className="bg-amber-500/10 text-amber-400 p-3 rounded-lg">
                  <HelpCircle className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Avg Gamma Ray</div>
                  <div className="text-2xl font-bold font-mono text-slate-100">{avgGr.toFixed(1)} <span className="text-sm font-normal text-slate-450">API</span></div>
                </div>
              </div>

              {/* Card: Depth Span */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-md flex items-center space-x-4">
                <div className="bg-sky-500/10 text-sky-400 p-3 rounded-lg">
                  <ChevronRight className="w-6 h-6 rotate-90" />
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold tracking-wider">Depth Range</div>
                  <div className="text-lg font-bold font-mono text-slate-100 truncate">
                    {totalRuns > 0 ? `${minMd.toFixed(0)} - ${maxMd.toFixed(0)} ft` : 'N/A'}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Visualizations Section (SVG Plots) */}
            {totalRuns > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* SVG 2D Trajectory & Boundary Plot */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-md col-span-1 lg:col-span-2">
                  <h4 className="text-sm font-semibold text-slate-300 mb-4 uppercase tracking-wider flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> 2D Geosteering Trajectory & Reservoir Boundaries
                  </h4>
                  <div className="relative">
                    <svg viewBox="0 0 800 250" className="w-full h-auto overflow-visible">
                      
                      {/* Horizontal Grid lines */}
                      <line x1="50" y1="20" x2="780" y2="20" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="50" y1="76.6" x2="780" y2="76.6" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="50" y1="133.3" x2="780" y2="133.3" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="50" y1="190" x2="780" y2="190" stroke="#334155" strokeWidth="1.5" />
                      
                      {/* Labels */}
                      <text x="415" y="225" className="text-[10px] fill-slate-400 font-medium text-center" textAnchor="middle">Measured Depth (MD - ft)</text>
                      <text x="15" y="105" className="text-[10px] fill-slate-400 font-medium" textAnchor="middle" transform="rotate(-90 15 105)">TVD / Z (depth - ft)</text>
                      
                      {/* Left Z ticks */}
                      <text x="40" y="24" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{maxPlotZ.toFixed(0)}</text>
                      <text x="40" y="109" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{((maxPlotZ + minPlotZ) / 2).toFixed(0)}</text>
                      <text x="40" y="194" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{minPlotZ.toFixed(0)}</text>

                      {/* Shaded Reservoir Envelope Pay Zone */}
                      {sortedHistory.length >= 2 && (
                        <polygon
                          points={getPayZonePolygon()}
                          className="fill-emerald-500/10 stroke-emerald-600/30 stroke-1"
                        />
                      )}

                      {/* Boundary Lines */}
                      {sortedHistory.length >= 2 && (
                        <>
                          {/* Top boundary line */}
                          <polyline
                            fill="none"
                            stroke="#22c55e"
                            strokeWidth="1.5"
                            strokeDasharray="4"
                            points={sortedHistory.map(r => {
                              const x = 50 + ((r.measuredDepth - minMd) / mdRange) * 730;
                              const y = 190 - (((r.z + r.tvt / 2) - minPlotZ) / zPlotRange) * 150 + 20;
                              return `${x},${y}`;
                            }).join(' ')}
                          />
                          {/* Bottom boundary line */}
                          <polyline
                            fill="none"
                            stroke="#e11d48"
                            strokeWidth="1.5"
                            strokeDasharray="4"
                            points={sortedHistory.map(r => {
                              const x = 50 + ((r.measuredDepth - minMd) / mdRange) * 730;
                              const y = 190 - (((r.z - r.tvt / 2) - minPlotZ) / zPlotRange) * 150 + 20;
                              return `${x},${y}`;
                            }).join(' ')}
                          />
                        </>
                      )}

                      {/* Wellbore Trajectory Path */}
                      {sortedHistory.length >= 2 ? (
                        <polyline
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="2"
                          points={sortedHistory.map(r => {
                            const x = 50 + ((r.measuredDepth - minMd) / mdRange) * 730;
                            const y = 190 - ((r.z - minPlotZ) / zPlotRange) * 150 + 20;
                            return `${x},${y}`;
                          }).join(' ')}
                        />
                      ) : (
                        sortedHistory.length === 1 && (
                          <circle
                            cx={50 + 365}
                            cy={190 - ((sortedHistory[0].z - minPlotZ) / zPlotRange) * 150 + 20}
                            r="6"
                            className="fill-white"
                          />
                        )
                      )}

                      {/* Trajectory Points */}
                      {sortedHistory.map((item) => {
                        const x = 50 + ((item.measuredDepth - minMd) / mdRange) * 730;
                        const y = 190 - ((item.z - minPlotZ) / zPlotRange) * 150 + 20;
                        return (
                          <g key={item.id} className="group/dot">
                            <circle
                              cx={x}
                              cy={y}
                              r="4"
                              className="fill-white stroke-slate-900 stroke-2 hover:r-6 hover:fill-orange-400 transition-all cursor-pointer"
                            />
                            <title>{`MD: ${item.measuredDepth} ft\nZ: ${item.z} ft\nTVT: ${item.tvt.toFixed(2)} ft\nGR: ${item.gammaRay} API`}</title>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* SVG Chart: TVT vs MD */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-md">
                  <h4 className="text-sm font-semibold text-slate-300 mb-4 uppercase tracking-wider flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-orange-500"></span> True Vertical Thickness (TVT) Profile
                  </h4>
                  <div className="relative">
                    <svg viewBox="0 0 500 220" className="w-full h-auto overflow-visible">
                      <defs>
                        <linearGradient id="tvtGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#f97316" stopOpacity="0.4" />
                          <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      
                      {/* Grid Lines */}
                      <line x1="50" y1="20" x2="480" y2="20" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="50" y1="76.6" x2="480" y2="76.6" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="50" y1="133.3" x2="480" y2="133.3" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="50" y1="190" x2="480" y2="190" stroke="#334155" strokeWidth="1.5" />
                      
                      {/* Axis Titles */}
                      <text x="265" y="215" className="text-[10px] fill-slate-400 font-medium text-center" textAnchor="middle">Measured Depth (MD - ft)</text>
                      <text x="15" y="105" className="text-[10px] fill-slate-400 font-medium" textAnchor="middle" transform="rotate(-90 15 105)">TVT (ft)</text>
                      
                      {/* Left Y-axis ticks */}
                      <text x="40" y="24" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{maxTvtVal.toFixed(1)}</text>
                      <text x="40" y="109" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{((maxTvtVal + minTvtVal) / 2).toFixed(1)}</text>
                      <text x="40" y="194" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{minTvtVal.toFixed(1)}</text>

                      {/* Area Fill */}
                      {sortedHistory.length >= 2 && (
                        <polygon points={getTvtAreaPoints()} fill="url(#tvtGrad)" />
                      )}

                      {/* Trend Line */}
                      {sortedHistory.length >= 2 ? (
                        <polyline
                          fill="none"
                          stroke="#f97316"
                          strokeWidth="2.5"
                          points={getTvtPoints()}
                        />
                      ) : (
                        sortedHistory.length === 1 && (
                          <circle cx={50 + 205} cy={20 + 85} r="5" className="fill-orange-500" />
                        )
                      )}

                      {/* Interactive Dots */}
                      {sortedHistory.map((item) => {
                        const x = 50 + ((item.measuredDepth - minMd) / mdRange) * 410;
                        const y = 190 - ((item.tvt - minTvtVal) / tvtRange) * 150;
                        return (
                          <g key={item.id} className="group/dot">
                            <circle
                              cx={x}
                              cy={y}
                              r="5"
                              className="fill-orange-500 stroke-slate-900 stroke-2 hover:r-7 transition-all cursor-pointer"
                            />
                            <title>{`Timestamp: ${item.timestamp}\nMeasured Depth: ${item.measuredDepth} ft\nPredicted TVT: ${item.tvt.toFixed(3)} ft`}</title>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* SVG Chart: Gamma Ray Log Plot */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-md">
                  <h4 className="text-sm font-semibold text-slate-300 mb-4 uppercase tracking-wider flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span> Gamma Ray (GR) Log Plot
                  </h4>
                  <div className="relative">
                    <svg viewBox="0 0 500 220" className="w-full h-auto overflow-visible">
                      <defs>
                        <linearGradient id="grGrad" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.4" />
                          <stop offset="100%" stopColor="#6366f1" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      
                      {/* Grid Lines */}
                      <line x1="50" y1="20" x2="50" y2="170" stroke="#334155" strokeWidth="1.5" />
                      <line x1="186.6" y1="20" x2="186.6" y2="170" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="323.3" y1="20" x2="323.3" y2="170" stroke="#1e293b" strokeDasharray="3" />
                      <line x1="460" y1="20" x2="460" y2="170" stroke="#1e293b" strokeDasharray="3" />
                      
                      {/* Bottom axis line */}
                      <line x1="50" y1="170" x2="460" y2="170" stroke="#334155" strokeWidth="1.5" />
                      
                      {/* Axis Titles */}
                      <text x="265" y="195" className="text-[10px] fill-slate-400 font-medium text-center" textAnchor="middle">Gamma Ray intensity (GR - API)</text>
                      <text x="15" y="95" className="text-[10px] fill-slate-400 font-medium" textAnchor="middle" transform="rotate(-90 15 95)">Depth Log (MD - ft)</text>
                      
                      {/* Bottom X-axis ticks */}
                      <text x="50" y="184" className="text-[9px] fill-slate-500 font-mono" textAnchor="middle">{minGrVal.toFixed(0)}</text>
                      <text x="255" y="184" className="text-[9px] fill-slate-500 font-mono" textAnchor="middle">{((minGrVal + maxGrVal) / 2).toFixed(0)}</text>
                      <text x="460" y="184" className="text-[9px] fill-slate-500 font-mono" textAnchor="middle">{maxGrVal.toFixed(0)}</text>

                      {/* Left Y-axis ticks */}
                      <text x="40" y="24" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{minMd.toFixed(0)}</text>
                      <text x="40" y="99" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{((minMd + maxMd) / 2).toFixed(0)}</text>
                      <text x="40" y="174" className="text-[9px] fill-slate-500 font-mono" textAnchor="end">{maxMd.toFixed(0)}</text>

                      {/* Area Fill */}
                      {sortedHistory.length >= 2 && (
                        <polygon points={getGrAreaPoints()} fill="url(#grGrad)" />
                      )}

                      {/* Gamma Ray Log Line */}
                      {sortedHistory.length >= 2 ? (
                        <polyline
                          fill="none"
                          stroke="#6366f1"
                          strokeWidth="2.5"
                          points={getGrPoints()}
                        />
                      ) : (
                        sortedHistory.length === 1 && (
                          <circle cx={50 + 205} cy={20 + 85} r="5" className="fill-indigo-500" />
                        )
                      )}

                      {/* Interactive Dots */}
                      {sortedHistory.map((item) => {
                        const x = 50 + ((item.gammaRay - minGrVal) / grRange) * 410;
                        const y = 20 + ((item.measuredDepth - minMd) / mdRange) * 150;
                        return (
                          <g key={item.id} className="group/dot">
                            <circle
                              cx={x}
                              cy={y}
                              r="5"
                              className="fill-indigo-500 stroke-slate-900 stroke-2 hover:r-7 transition-all cursor-pointer"
                            />
                            <title>{`Timestamp: ${item.timestamp}\nMeasured Depth: ${item.measuredDepth} ft\nGamma Ray Log: ${item.gammaRay} API`}</title>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 3. History Logs Table Section */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl">
              <div className="flex justify-between items-center mb-6 pb-3 border-b border-slate-800 flex-wrap gap-4">
                <div className="flex items-center space-x-2">
                  <span className="text-slate-400">📋</span>
                  <h3 className="text-lg font-semibold text-slate-200">Wellbore Geosteering History Logs</h3>
                </div>
                
                {history.length > 0 && (
                  <div className="flex items-center space-x-3">
                    <button
                      onClick={exportToCSV}
                      className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Export CSV
                    </button>
                    <button
                      onClick={clearHistory}
                      className="px-3.5 py-1.5 bg-rose-950/40 hover:bg-rose-950/60 border border-rose-900/60 text-rose-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash className="w-3.5 h-3.5" /> Clear All
                    </button>
                  </div>
                )}
              </div>

              {history.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase tracking-wider">
                        <th className="py-3 px-4 font-semibold">Timestamp</th>
                        <th className="py-3 px-4 font-semibold text-right">MD (ft)</th>
                        <th className="py-3 px-4 font-semibold text-right">Gamma Ray (API)</th>
                        <th className="py-3 px-4 font-semibold text-right">Z (ft)</th>
                        <th className="py-3 px-4 font-semibold text-right">Predicted TVT (ft)</th>
                        <th className="py-3 px-4 font-semibold text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-sm">
                      {history.map((record) => (
                        <tr key={record.id} className="hover:bg-slate-800/40 transition-colors text-slate-300">
                          <td className="py-3 px-4 text-slate-400 text-xs font-mono">{record.timestamp}</td>
                          <td className="py-3 px-4 text-right font-mono">{record.measuredDepth.toFixed(1)}</td>
                          <td className="py-3 px-4 text-right font-mono">{record.gammaRay.toFixed(1)}</td>
                          <td className="py-3 px-4 text-right font-mono">{record.z.toFixed(1)}</td>
                          <td className="py-3 px-4 text-right font-mono text-orange-400 font-bold">{record.tvt.toFixed(3)}</td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => deleteRecord(record.id)}
                              className="text-slate-500 hover:text-rose-400 p-1 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Delete Record"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 text-slate-500 font-medium">
                  🌌 No geology prediction runs logged yet. Try running some predictions above!
                </div>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}