import React, { useState, useEffect, useRef } from 'react';
import {
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
  AlertTriangle,
  CloudSun,
  Map as MapIcon,
  Orbit,
  Sprout,
  MoreHorizontal,
  Crosshair,
  Sparkles,
  Satellite,
} from 'lucide-react';
import { WeatherTelemetry, OpticMode } from '../services/types';
import { calculateSprayWindow, SprayCondition } from '../services/agri';
import { AuroraData, IssTelemetry } from '../services/space';
import { formatUpdated } from './UpdatedStamp';

export type RightPanelTab = 'weather' | 'farm' | 'prices';

// Plain-language spray status (header chip and Farm tab)
export const SPRAY_LABEL: Record<SprayCondition['status'], string> = {
  OPTIMAL: 'Good to spray',
  MARGINAL_LOW: 'Spraying: humid',
  CAUTION_HIGH: 'Spraying: caution',
  UNSUITABLE_EVAPORATION: 'Too dry to spray',
  DRIFT_RISK: 'Drift risk',
  INVERSION_RISK: 'Inversion risk',
};

interface HeaderHUDProps {
  weather: WeatherTelemetry | null;
  onRecenter: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  activeLayersCount?: number;
  criticalAlert?: string | null;
  opticMode?: OpticMode;
  onChangeOpticMode?: (mode: OpticMode) => void;
  isLeftPanelOpen?: boolean;
  onToggleLeftPanel?: () => void;
  isRightPanelOpen?: boolean;
  onToggleRightPanel?: (tab?: RightPanelTab) => void;
  rightPanelTab?: RightPanelTab;
  onCollapseAllPanels?: () => void;
  viewDimension?: '2d' | '3d' | 'town';
  onToggleViewDimension?: (dim: '2d' | '3d' | 'town') => void;
  screen?: 'today' | 'map'; // the summary page or the map
  onShowToday?: () => void;
  aurora?: AuroraData | null;
  iss?: IssTelemetry | null;
  onTrackIss?: () => void;
}

export const HeaderHUD: React.FC<HeaderHUDProps> = ({
  weather,
  onRecenter,
  onRefresh,
  isRefreshing,
  criticalAlert,
  isLeftPanelOpen = false,
  isRightPanelOpen = false,
  onToggleRightPanel,
  rightPanelTab = 'weather',
  onCollapseAllPanels,
  viewDimension = '2d',
  onToggleViewDimension,
  screen = 'map',
  onShowToday,
  aurora = null,
  iss = null,
  onTrackIss,
}) => {
  const [isKiosk, setIsKiosk] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const wakeLockRef = useRef<any>(null);

  const spray: SprayCondition | null = weather
    ? calculateSprayWindow(weather.temperatureC, weather.humidityPercent, weather.windSpeedKmh)
    : null;
  const auroraLikely = (aurora?.kpIndex ?? 0) >= 5;

  // Full screen keeps the screen awake (wall-mounted displays)
  useEffect(() => {
    const handleFullscreenChange = async () => {
      const isFs = !!document.fullscreenElement;
      setIsKiosk(isFs);
      if (isFs) {
        try {
          if ('wakeLock' in navigator) {
            wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
          }
        } catch (e) {
          console.warn('Wake Lock request failed:', e);
        }
      } else if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {}
        wakeLockRef.current = null;
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      if (wakeLockRef.current) {
        try {
          wakeLockRef.current.release();
        } catch {}
      }
    };
  }, []);

  // Close the menu on an outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      console.warn('Fullscreen request failed:', err);
    }
  };

  const menuItem = (icon: React.ReactNode, label: string, onClick: () => void, hint?: string) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setMenuOpen(false);
        onClick();
      }}
      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
    >
      <span className="text-slate-400">{icon}</span>
      <span className="flex-1">{label}</span>
      {hint && <span className="text-xs text-slate-400">{hint}</span>}
    </button>
  );

  return (
    <header className="relative z-30 flex items-center justify-between gap-2 px-3 md:px-4 py-2 bg-slate-950/95 border-b border-slate-800 backdrop-blur-md h-12 md:h-14 flex-shrink-0 select-none">
      {/* Name */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        <MapPin className="hidden sm:block w-5 h-5 text-emerald-400 flex-shrink-0" />
        <div className="min-w-0 leading-tight">
          <h1 className="text-sm md:text-base font-bold text-slate-100 whitespace-nowrap truncate">North Perth</h1>
          <p className="hidden sm:block text-[13px] text-slate-400 truncate">Listowel · Atwood · Monkton · Wallace</p>
        </div>
      </div>

      {/* Official alert, when there is one */}
      {criticalAlert && (
        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-950/80 border border-rose-500/70 text-rose-200 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
          <span className="font-semibold">{criticalAlert}</span>
        </div>
      )}

      <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 text-xs flex-shrink-0">
        {/* Spray conditions */}
        {spray && (
          <button
            onClick={() => onToggleRightPanel?.('farm')}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
              spray.status === 'OPTIMAL'
                ? 'bg-emerald-950/80 border-emerald-600/60 text-emerald-200'
                : spray.status === 'DRIFT_RISK' || spray.status === 'INVERSION_RISK'
                ? 'bg-rose-950/80 border-rose-600/60 text-rose-200'
                : 'bg-amber-950/80 border-amber-600/60 text-amber-200'
            }`}
            title={`Delta-T ${spray.deltaTCelsius}°C (updated ${formatUpdated(weather!.updatedAt)}). Opens the Farm tab.`}
          >
            <Sprout className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="hidden sm:inline">{SPRAY_LABEL[spray.status]}</span>
          </button>
        )}

        {/* Aurora only when it may be visible */}
        {auroraLikely && (
          <span
            className="hidden md:flex items-center gap-1 px-2 py-1 rounded-md border border-purple-500/60 bg-purple-950/70 text-purple-200"
            title={`Aurora Kp ${aurora!.kpIndex}: northern lights may be visible over Perth County tonight`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Aurora possible
          </span>
        )}

        {/* Weather */}
        {weather && (
          <button
            onClick={() => {
              if (isRightPanelOpen && rightPanelTab === 'weather') onToggleRightPanel?.();
              else onToggleRightPanel?.('weather');
            }}
            // On phones the summary page already shows the temperature large, and the header is full
            className={`${screen === 'today' ? 'hidden sm:flex' : 'flex'} items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
              isRightPanelOpen && rightPanelTab === 'weather'
                ? 'bg-slate-800 border-cyan-500/60 text-white'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
            title={`North Perth weather (updated ${formatUpdated(weather.updatedAt)}). Opens the Weather tab.`}
          >
            <CloudSun className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
            <span className="font-semibold">{weather.temperatureC}°C</span>
            <span className="hidden xl:inline text-slate-400">{weather.conditionLabel}</span>
          </button>
        )}

        {/* Flat map or 3D */}
        {onToggleViewDimension && (
          <div className="flex items-center rounded-md border border-slate-700 bg-slate-900 p-0.5" role="group" aria-label="Page">
            {onShowToday && (
              <button
                onClick={onShowToday}
                aria-pressed={screen === 'today'}
                title="Today's summary: weather, roads and farm"
                className={`flex items-center gap-1 px-2 py-0.5 rounded font-semibold cursor-pointer transition-colors ${
                  screen === 'today' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Today
              </button>
            )}
            {(
              [
                ['2d', 'Map', 'Flat map'],
                ['3d', '3D', '3D globe and terrain'],
                ['town', 'Town', 'Walkable 3D Listowel (LiDAR + Blender + LIO orthophotos)'],
              ] as const
            ).map(([dim, label, title]) => (
              <button
                key={dim}
                onClick={() => onToggleViewDimension(dim)}
                aria-pressed={screen === 'map' && viewDimension === dim}
                title={title}
                className={`flex items-center gap-1 px-2 py-0.5 rounded font-semibold cursor-pointer transition-colors ${
                  screen === 'map' && viewDimension === dim ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {dim === '3d' && <Orbit className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Everything else */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="More"
            className={`flex items-center justify-center min-h-[32px] min-w-[32px] rounded-md border cursor-pointer transition-colors ${
              menuOpen ? 'bg-slate-800 border-slate-600 text-white' : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            <MoreHorizontal className={`w-4 h-4 ${isRefreshing ? 'animate-pulse text-cyan-300' : ''}`} />
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 top-full mt-1.5 w-60 py-1 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl z-50">
              {menuItem(<Crosshair className="w-4 h-4" />, 'Back to Listowel', onRecenter)}
              {menuItem(<RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />, 'Refresh live data', onRefresh)}
              {(isLeftPanelOpen || isRightPanelOpen) &&
                onCollapseAllPanels &&
                menuItem(<MapIcon className="w-4 h-4" />, 'Hide side panels', onCollapseAllPanels)}
              {menuItem(
                isKiosk ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />,
                isKiosk ? 'Exit full screen' : 'Full screen',
                toggleFullscreen,
                isKiosk ? undefined : 'keeps screen on'
              )}
              {iss && onTrackIss && menuItem(<Satellite className="w-4 h-4" />, 'Find the space station', onTrackIss)}
              <div className="mt-1 px-3 pt-2 pb-1 border-t border-slate-800 text-[13px] text-slate-400">
                Northern lights: {aurora ? `Kp ${aurora.kpIndex}${auroraLikely ? ', may be visible tonight' : ', unlikely tonight'}` : 'reading unavailable'}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
