import React from 'react';
import {
  Layers,
  MapPin,
  Plane,
  CloudRain,
  Waves,
  Satellite,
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
  TrafficCone,
} from 'lucide-react';
import { ActiveLayers, OpticMode } from '../services/types';

export type LayerPreset = 'all' | 'weather' | 'rivers' | 'airspace';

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
  onApplyPreset?: (preset: LayerPreset) => void;
  onClose?: () => void;
}

interface LayerItem {
  key: keyof ActiveLayers;
  label: string;
  hint: string;
  icon: React.ReactNode;
  count?: number;
  only3d?: boolean;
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
  onApplyPreset,
  onClose,
}) => {
  const groups: { title: string; items: LayerItem[] }[] = [
    {
      title: 'Weather',
      items: [
        { key: 'radar', label: 'Rain and snow radar', hint: 'Environment Canada radar', icon: <CloudRain className="w-4 h-4" /> },
        { key: 'lightning', label: 'Lightning', hint: 'Strikes in the last 10 minutes', icon: <Zap className="w-4 h-4" />, only3d: true },
        { key: 'clouds', label: 'Clouds from satellite', hint: 'Last 3 hours, scrub back in time', icon: <Cloud className="w-4 h-4" />, only3d: true },
        { key: 'wind', label: 'Wind forecast', hint: 'Next 24 hours', icon: <Wind className="w-4 h-4" />, only3d: true },
        { key: 'squall', label: 'Lake Huron snow squalls', hint: 'Site estimate, not official', icon: <Wind className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Around town',
      items: [
        { key: 'towns', label: 'Town names', hint: 'Listowel, Atwood, Monkton and more', icon: <MapPin className="w-4 h-4" /> },
        { key: 'roads511', label: 'Highway closures and conditions', hint: 'Ontario 511: closures, winter roads, load limits', icon: <TrafficCone className="w-4 h-4" /> },
        { key: 'cams', label: 'Road cameras', hint: 'Ontario 511 highway cameras', icon: <Camera className="w-4 h-4" />, count: camCount },
        { key: 'river', label: 'River levels', hint: 'Maitland River gauges', icon: <Waves className="w-4 h-4" /> },
        { key: 'helipad', label: 'Hospital helipad', hint: 'Listowel Memorial Hospital', icon: <Crosshair className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Farm',
      items: [
        { key: 'agriHubs', label: 'Elevators, mills and auction', hint: 'Ag businesses near North Perth', icon: <Building2 className="w-4 h-4" /> },
        { key: 'drought', label: 'Drought map', hint: 'Agriculture Canada drought monitor', icon: <Sprout className="w-4 h-4" /> },
        { key: 'fires', label: 'Wildfires', hint: 'Satellite fire detections, last 24 h', icon: <Flame className="w-4 h-4" />, only3d: true },
      ],
    },
    {
      title: 'Sky and lake',
      items: [
        { key: 'flights', label: 'Planes overhead', hint: 'Live aircraft positions', icon: <Plane className="w-4 h-4" />, count: flightCount },
        { key: 'military', label: 'Military planes and bases', hint: 'Aircraft that broadcast their position', icon: <Shield className="w-4 h-4" />, count: milFlightCount },
        { key: 'maritime', label: 'Ships on Lake Huron', hint: 'Around Goderich', icon: <Ship className="w-4 h-4" />, count: vesselCount },
        { key: 'satellites', label: 'Satellites', hint: 'Space station and satellites overhead', icon: <Satellite className="w-4 h-4" /> },
        { key: 'seismic', label: 'Earthquakes', hint: 'Recent quakes in the region', icon: <Activity className="w-4 h-4" /> },
      ],
    },
  ];

  const presets: [LayerPreset, string][] = [
    ['weather', 'Weather'],
    ['rivers', 'Rivers'],
    ['airspace', 'Sky'],
    ['all', 'Everything'],
  ];

  return (
    <aside className="w-72 sm:w-80 flex-shrink-0 flex flex-col bg-slate-950/95 border-r border-slate-800 backdrop-blur-md overflow-hidden z-20 shadow-2xl">
      {/* Title */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-slate-100">What the map shows</h2>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer transition-colors"
            title="Close"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Quick picks (switch a set of layers at once) */}
        {onApplyPreset && (
          <div>
            <div className="mb-1.5 text-[11px] text-slate-400">Quick picks</div>
            <div className="grid grid-cols-4 gap-1">
              {presets.map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="px-1 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-600 text-[11px] text-slate-200 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {groups.map((group) => (
          <div key={group.title}>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group.title}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = layers[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="switch"
                    aria-checked={isActive}
                    onClick={() => onToggleLayer(item.key)}
                    className="w-full flex items-center gap-3 px-2 py-1.5 rounded-md text-left hover:bg-slate-900 cursor-pointer transition-colors"
                  >
                    <span className={isActive ? 'text-cyan-400' : 'text-slate-600'}>{item.icon}</span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-xs ${isActive ? 'text-slate-100' : 'text-slate-400'}`}>
                        {item.label}
                        {item.count !== undefined && item.count > 0 && (
                          <span className="ml-1.5 text-[10px] text-slate-500 tabular-nums">{item.count}</span>
                        )}
                      </span>
                      <span className="block text-[10px] text-slate-500 truncate">
                        {item.hint}
                        {item.only3d && ' · 3D view'}
                      </span>
                    </span>
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${
                        isActive ? 'bg-cyan-500 border-cyan-400 text-slate-950' : 'border-slate-600'
                      }`}
                    >
                      {isActive && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Radar see-through */}
        {layers.radar && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Radar see-through</span>
              <span className="text-slate-300 tabular-nums">{Math.round(radarOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={radarOpacity}
              onChange={(e) => onChangeRadarOpacity(parseFloat(e.target.value))}
              aria-label="Radar opacity"
              className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none"
            />
          </div>
        )}

        {/* Map colour style */}
        {onChangeOpticMode && (
          <div className="space-y-1.5">
            <div className="text-[11px] text-slate-400">Map colours</div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['normal', 'Normal', 'Standard colour'],
                  ['flir', 'Thermal', 'Thermal-camera look (white is warm)'],
                  ['nvg', 'Night', 'Night-vision green'],
                  ['crt', 'Retro', 'Old monitor scanlines'],
                ] as [OpticMode, string, string][]
              ).map(([mode, label, title]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeOpticMode(mode)}
                  title={title}
                  aria-pressed={opticMode === mode}
                  className={`py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                    opticMode === mode
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
