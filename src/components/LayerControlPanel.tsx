import React from 'react';
import {
  Layers,
  MapPin,
  Plane,
  CloudRain,
  Waves,
  Satellite,
  Sliders,
  Check,
  Wind,
  Crosshair,
  Activity,
  Sprout,
  Ship,
  Shield,
  X,
  Building2,
  Camera,
  Zap,
  Cloud,
  Flame,
} from 'lucide-react';
import { ActiveLayers, OpticMode } from '../services/types';

interface LayerControlPanelProps {
  layers: ActiveLayers;
  onToggleLayer: (key: keyof ActiveLayers) => void;
  radarOpacity: number;
  onChangeRadarOpacity: (val: number) => void;
  flightCount: number;
  vesselCount?: number;
  milFlightCount?: number;
  camCount?: number;
  opticMode?: OpticMode;
  onChangeOpticMode?: (mode: OpticMode) => void;
  onClose?: () => void;
}

export const LayerControlPanel: React.FC<LayerControlPanelProps> = ({
  layers,
  onToggleLayer,
  radarOpacity,
  onChangeRadarOpacity,
  flightCount,
  vesselCount = 0,
  milFlightCount = 0,
  camCount = 0,
  opticMode = 'normal',
  onChangeOpticMode,
  onClose,
}) => {
  const layerItems: {
    key: keyof ActiveLayers;
    label: string;
    sublabel: string;
    icon: React.ReactNode;
    color: string;
    badge?: string;
  }[] = [
    {
      key: 'towns',
      label: 'Town & Sector Badges',
      sublabel: 'Listowel, Atwood, Monkton, etc.',
      icon: <MapPin className="w-4 h-4" />,
      color: 'text-cyan-400',
      badge: '8 TOWNS',
    },
    {
      key: 'agriHubs',
      label: 'Grain Elevators & Ag Hubs',
      sublabel: 'Hensall, Snobelen, auction, mills',
      icon: <Building2 className="w-4 h-4" />,
      color: 'text-emerald-400',
      badge: '7 HUBS',
    },
    {
      key: 'cams',
      label: 'MTO Road Cams',
      sublabel: 'Live 511 snapshots within 75 km (Hwy 23, 401, 7/8, 21…)',
      icon: <Camera className="w-4 h-4" />,
      color: 'text-indigo-400',
      badge: `${camCount} CAMS`,
    },
    {
      key: 'radar',
      label: 'Live Doppler Radar',
      sublabel: 'Environment Canada radar (3D) / RainViewer (2D)',
      icon: <CloudRain className="w-4 h-4" />,
      color: 'text-cyan-400',
      badge: 'LIVE DOPPLER',
    },
    {
      key: 'squall',
      label: 'Huron Squall Streamers',
      sublabel: 'Site estimate, not official',
      icon: <Wind className="w-4 h-4" />,
      color: 'text-blue-400',
      badge: 'SQUALL',
    },
    {
      key: 'flights',
      label: 'Airspace Overhead',
      sublabel: 'Live ADS-B Receiver Mesh',
      icon: <Plane className="w-4 h-4" />,
      color: 'text-amber-400',
      badge: `${flightCount} TRACKED`,
    },
    {
      key: 'maritime',
      label: 'Lake Huron Maritime AIS',
      sublabel: 'Goderich Port & Seaway Mesh',
      icon: <Ship className="w-4 h-4" />,
      color: 'text-teal-400',
      badge: `${vesselCount} SHIPS`,
    },
    {
      key: 'helipad',
      label: 'LMH Hospital Helipad',
      sublabel: 'Listowel Memorial (CPN5)',
      icon: <Crosshair className="w-4 h-4" />,
      color: 'text-rose-400',
      badge: 'CPN5',
    },
    {
      key: 'river',
      label: 'Maitland River Gauges',
      sublabel: 'ECCC WaterOffice Stations',
      icon: <Waves className="w-4 h-4" />,
      color: 'text-emerald-400',
      badge: 'LIVE ECCC',
    },
    {
      key: 'seismic',
      label: 'Regional Seismic Monitor',
      sublabel: 'USGS & Earthquakes Canada',
      icon: <Activity className="w-4 h-4" />,
      color: 'text-amber-400',
      badge: 'USGS LIVE',
    },
    {
      key: 'drought',
      label: 'Canadian Drought Monitor',
      sublabel: 'AAFC National Spatial WMS',
      icon: <Sprout className="w-4 h-4" />,
      color: 'text-amber-500',
      badge: 'AAFC CDM',
    },
    {
      key: 'military',
      label: 'Military Flights & Bases',
      sublabel: 'ADS-B Transponders & CAF Bases',
      icon: <Shield className="w-4 h-4" />,
      color: 'text-red-400',
      badge: `${milFlightCount} MIL AIRCRAFT`,
    },
    {
      key: 'satellites',
      label: 'Orbital Overpasses',
      sublabel: 'Live ISS Space Station',
      icon: <Satellite className="w-4 h-4" />,
      color: 'text-purple-400',
      badge: 'ISS LIVE',
    },
    {
      key: 'lightning',
      label: 'Lightning',
      sublabel: 'Environment Canada lightning density, 10-min (3D view)',
      icon: <Zap className="w-4 h-4" />,
      color: 'text-yellow-300',
      badge: 'ECCC CLDN',
    },
    {
      key: 'clouds',
      label: 'Satellite Clouds',
      sublabel: 'GOES-East imagery, scrub the last 3 h (3D view)',
      icon: <Cloud className="w-4 h-4" />,
      color: 'text-slate-300',
      badge: 'GOES-EAST',
    },
    {
      key: 'wind',
      label: 'Forecast Wind',
      sublabel: 'HRDPS 2.5 km model, next 24 h (3D view)',
      icon: <Wind className="w-4 h-4" />,
      color: 'text-sky-300',
      badge: 'HRDPS',
    },
    {
      key: 'fires',
      label: 'Wildfire Hotspots',
      sublabel: 'Satellite detections, last 24 h (CWFIS, 3D view)',
      icon: <Flame className="w-4 h-4" />,
      color: 'text-orange-400',
      badge: 'CWFIS',
    },
  ];

  return (
    <aside
      className="w-72 sm:w-80 flex-shrink-0 flex flex-col border-r overflow-hidden z-20 shadow-lg font-sans"
      style={{
        backgroundColor: 'var(--np-surface)',
        borderColor: 'var(--np-border)',
        color: 'var(--np-ink)',
      }}
    >
      {/* Panel Title */}
      <div
        className="flex items-center justify-between px-3.5 py-3 border-b"
        style={{
          backgroundColor: 'var(--np-surface-2)',
          borderColor: 'var(--np-border)',
        }}
      >
        <div className="flex items-center gap-2">
          <div
            className="flex items-center justify-center w-7 h-7 rounded-lg"
            style={{ backgroundColor: 'var(--np-accent-soft)', color: 'var(--np-accent)' }}
          >
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold leading-tight" style={{ color: 'var(--np-ink)' }}>
              Map Layers
            </h2>
            <p className="text-[11px] leading-tight" style={{ color: 'var(--np-muted)' }}>
              Toggle live overlays
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'var(--np-accent-soft)',
              borderColor: 'var(--np-accent-border)',
              color: 'var(--np-accent-ink)',
            }}
          >
            ORACLE
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg border cursor-pointer transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'var(--np-surface)',
                borderColor: 'var(--np-border)',
                color: 'var(--np-muted)',
              }}
              title="Hide Layers"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Layer List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {layerItems.map((item) => {
          const isActive = layers[item.key];
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onToggleLayer(item.key)}
              className="w-full text-left flex items-center justify-between gap-2 p-2.5 rounded-xl cursor-pointer border transition-all hover:opacity-95"
              style={
                isActive
                  ? {
                      backgroundColor: 'var(--np-accent-soft)',
                      borderColor: 'var(--np-accent-border)',
                    }
                  : {
                      backgroundColor: 'var(--np-surface-2)',
                      borderColor: 'var(--np-border)',
                    }
              }
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="flex items-center justify-center w-8 h-8 rounded-lg border flex-shrink-0 transition-colors"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--np-surface)',
                          borderColor: 'var(--np-accent-border)',
                          color: 'var(--np-accent)',
                        }
                      : {
                          backgroundColor: 'var(--np-surface)',
                          borderColor: 'var(--np-border)',
                          color: 'var(--np-muted)',
                        }
                  }
                >
                  {item.icon}
                </div>
                <div className="min-w-0">
                  <div
                    className="text-xs font-bold leading-snug truncate"
                    style={{ color: isActive ? 'var(--np-ink)' : 'var(--np-muted)' }}
                  >
                    {item.label}
                  </div>
                  <p className="text-[11px] leading-tight truncate" style={{ color: 'var(--np-muted)' }}>
                    {item.sublabel}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                {item.badge && (
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded-md border"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--np-surface)',
                            borderColor: 'var(--np-accent-border)',
                            color: 'var(--np-accent-ink)',
                          }
                        : {
                            backgroundColor: 'var(--np-surface)',
                            borderColor: 'var(--np-border)',
                            color: 'var(--np-muted)',
                          }
                    }
                  >
                    {item.badge}
                  </span>
                )}
                <div
                  className="w-5 h-5 rounded-md border flex items-center justify-center transition-colors"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--np-accent)',
                          borderColor: 'var(--np-accent)',
                          color: '#ffffff',
                        }
                      : {
                          backgroundColor: 'var(--np-surface)',
                          borderColor: 'var(--np-border)',
                        }
                  }
                >
                  {isActive && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
              </div>
            </button>
          );
        })}

        {/* Doppler Radar Opacity Controls */}
        {layers.radar && (
          <div
            className="mt-3 p-3 rounded-xl border text-xs space-y-2"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
            }}
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--np-ink)' }}>
                <Sliders className="w-3.5 h-3.5" style={{ color: 'var(--np-accent)' }} />
                Radar Layer Opacity
              </span>
              <span className="font-bold" style={{ color: 'var(--np-accent)' }}>
                {Math.round(radarOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={radarOpacity}
              onChange={(e) => onChangeRadarOpacity(parseFloat(e.target.value))}
              className="w-full cursor-pointer h-1.5 rounded-lg"
              style={{ accentColor: 'var(--np-accent)' }}
            />
          </div>
        )}

        {/* View filter */}
        {onChangeOpticMode && (
          <div
            className="mt-3 p-3 rounded-xl border text-xs space-y-2"
            style={{
              backgroundColor: 'var(--np-surface-2)',
              borderColor: 'var(--np-border)',
            }}
          >
            <div className="text-[11px] font-semibold" style={{ color: 'var(--np-ink)' }}>
              View Filter
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['normal', 'STD', 'Standard colour'],
                  ['flir', 'FLIR', 'Thermal-style (white hot)'],
                  ['nvg', 'NVG', 'Night-vision green'],
                  ['crt', 'CRT', 'Monitor scanlines'],
                ] as [OpticMode, string, string][]
              ).map(([mode, label, title]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeOpticMode(mode)}
                  title={title}
                  className="py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors"
                  style={
                    opticMode === mode
                      ? {
                          backgroundColor: 'var(--np-accent)',
                          borderColor: 'var(--np-accent)',
                          color: '#ffffff',
                        }
                      : {
                          backgroundColor: 'var(--np-surface)',
                          borderColor: 'var(--np-border)',
                          color: 'var(--np-muted)',
                        }
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div
        className="px-3.5 py-2.5 border-t text-[11px] font-medium flex items-center justify-between"
        style={{
          backgroundColor: 'var(--np-surface-2)',
          borderColor: 'var(--np-border)',
          color: 'var(--np-muted)',
        }}
      >
        <span>Perth County</span>
        <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--np-accent)' }}>
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--np-accent)' }} />
          Live Synced
        </span>
      </div>
    </aside>
  );
};
