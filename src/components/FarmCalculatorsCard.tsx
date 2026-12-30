import React, { useState } from 'react';
import { Calculator, Droplet, Sprout } from 'lucide-react';

type CalcCrop = 'corn' | 'soy' | 'wheat';

const CROP_CFG: Record<
  CalcCrop,
  { label: string; targetPct: number; lbsPerBu: number; seedsPerBag: number; defaultPop: number; defaultBagCost: number; defaultMoist: number }
> = {
  corn: { label: 'Corn', targetPct: 15.0, lbsPerBu: 56, seedsPerBag: 80000, defaultPop: 33000, defaultBagCost: 340, defaultMoist: 21.5 },
  soy: { label: 'Soybeans', targetPct: 13.0, lbsPerBu: 60, seedsPerBag: 140000, defaultPop: 155000, defaultBagCost: 82, defaultMoist: 15.5 },
  wheat: { label: 'Wheat', targetPct: 14.0, lbsPerBu: 60, seedsPerBag: 1000000, defaultPop: 1500000, defaultBagCost: 95, defaultMoist: 16.5 },
};

export const FarmCalculatorsCard: React.FC = () => {
  // 1. Grain Drying & Shrink Estimator
  const [dryCrop, setDryCrop] = useState<CalcCrop>('corn');
  const [wetMoist, setWetMoist] = useState<number>(CROP_CFG.corn.defaultMoist);
  const [grossBu, setGrossBu] = useState<number>(1000);

  const dCfg = CROP_CFG[dryCrop];
  const pointsToRemove = Math.max(0, wetMoist - dCfg.targetPct);
  // Water shrink + typical 0.5% handling shrink when drying is required
  const waterShrinkPct =
    wetMoist > dCfg.targetPct
      ? ((wetMoist - dCfg.targetPct) / (100 - dCfg.targetPct)) * 100
      : 0;
  const totalShrinkPct = wetMoist > dCfg.targetPct ? waterShrinkPct + 0.5 : 0;
  const netDryBu = grossBu * (1 - totalShrinkPct / 100);
  const lostBu = Math.max(0, grossBu - netDryBu);
  const waterLbs = lostBu * dCfg.lbsPerBu;

  // 2. Seeding Rate & Bag Cost Estimator
  const [seedCrop, setSeedCrop] = useState<CalcCrop>('corn');
  const [acres, setAcres] = useState<number>(100);
  const [popPerAc, setPopPerAc] = useState<number>(CROP_CFG.corn.defaultPop);
  const [bagCost, setBagCost] = useState<number>(CROP_CFG.corn.defaultBagCost);

  const sCfg = CROP_CFG[seedCrop];
  const totalBags = Math.ceil((acres * popPerAc) / sCfg.seedsPerBag);
  const totalSeedCost = totalBags * bagCost;
  const costPerAc = acres > 0 ? totalSeedCost / acres : 0;

  const selectDryCrop = (c: CalcCrop) => {
    setDryCrop(c);
    setWetMoist(CROP_CFG[c].defaultMoist);
  };

  const selectSeedCrop = (c: CalcCrop) => {
    setSeedCrop(c);
    setPopPerAc(CROP_CFG[c].defaultPop);
    setBagCost(CROP_CFG[c].defaultBagCost);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
      {/* 1. Grain Drying & Shrink Estimator */}
      <section className="np-card p-4 sm:p-5 space-y-3.5 h-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
            <Droplet className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Grain Drying &amp; Shrink</span>
          </h3>
          <div className="flex gap-1">
            {(['corn', 'soy', 'wheat'] as CalcCrop[]).map((c) => (
              <button
                key={c}
                onClick={() => selectDryCrop(c)}
                className="px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer"
                style={
                  dryCrop === c
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                }
              >
                {CROP_CFG[c].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--np-muted)' }}>
              Wet Moisture: <strong>{wetMoist.toFixed(1)}%</strong>
            </label>
            <input
              type="range"
              min={dCfg.targetPct}
              max={dryCrop === 'corn' ? 35 : 24}
              step={0.5}
              value={wetMoist}
              onChange={(e) => setWetMoist(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--np-muted)' }}>
              Gross Wet Bushels
            </label>
            <input
              type="number"
              min={1}
              value={grossBu}
              onChange={(e) => setGrossBu(Math.max(1, Number(e.target.value)))}
              className="w-full px-2.5 py-1.5 rounded-lg border text-sm font-bold focus:outline-none"
              style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
            />
          </div>
        </div>

        {/* Visual Shrink Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] font-bold" style={{ color: 'var(--np-muted)' }}>
            <span>Dry Yield: {(100 - totalShrinkPct).toFixed(1)}%</span>
            <span>Shrink: {totalShrinkPct.toFixed(1)}% (-{pointsToRemove.toFixed(1)} pts)</span>
          </div>
          <div className="h-3 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--np-surface-2)' }}>
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.max(0, 100 - totalShrinkPct)}%` }} />
            <div className="h-full bg-amber-500 transition-all" style={{ width: `${Math.min(100, totalShrinkPct)}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="np-well p-2.5">
            <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Net Dry</div>
            <div className="text-sm font-extrabold" style={{ color: 'var(--np-accent-ink)' }}>
              {Math.round(netDryBu).toLocaleString()} bu
            </div>
          </div>
          <div className="np-well p-2.5">
            <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Shrink</div>
            <div className="text-sm font-extrabold">{Math.round(lostBu).toLocaleString()} bu</div>
          </div>
          <div className="np-well p-2.5">
            <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-muted)' }}>Water Out</div>
            <div className="text-sm font-extrabold">{Math.round(waterLbs).toLocaleString()} lb</div>
          </div>
        </div>
      </section>

      {/* 2. Seeding Rate & Input Cost Estimator */}
      <section className="np-card p-4 sm:p-5 space-y-3.5 h-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold">
            <Sprout className="w-4 h-4" style={{ color: 'var(--np-accent)' }} />
            <span>Seed Bags &amp; Cost Estimator</span>
          </h3>
          <div className="flex gap-1">
            {(['corn', 'soy', 'wheat'] as CalcCrop[]).map((c) => (
              <button
                key={c}
                onClick={() => selectSeedCrop(c)}
                className="px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer"
                style={
                  seedCrop === c
                    ? { backgroundColor: 'var(--np-accent)', borderColor: 'var(--np-accent)', color: '#ffffff' }
                    : { backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-muted)' }
                }
              >
                {CROP_CFG[c].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--np-muted)' }}>Acres</label>
            <input
              type="number"
              min={1}
              value={acres}
              onChange={(e) => setAcres(Math.max(1, Number(e.target.value)))}
              className="w-full px-2 py-1.5 rounded-lg border text-sm font-bold focus:outline-none"
              style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--np-muted)' }}>Seeds / ac</label>
            <input
              type="number"
              min={1000}
              step={1000}
              value={popPerAc}
              onChange={(e) => setPopPerAc(Math.max(1000, Number(e.target.value)))}
              className="w-full px-2 py-1.5 rounded-lg border text-sm font-bold focus:outline-none"
              style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--np-muted)' }}>$ / unit</label>
            <input
              type="number"
              min={1}
              value={bagCost}
              onChange={(e) => setBagCost(Math.max(1, Number(e.target.value)))}
              className="w-full px-2 py-1.5 rounded-lg border text-sm font-bold focus:outline-none"
              style={{ backgroundColor: 'var(--np-surface-2)', borderColor: 'var(--np-border)', color: 'var(--np-ink)' }}
            />
          </div>
        </div>

        <div
          className="p-3.5 rounded-xl border grid grid-cols-3 gap-2 text-center"
          style={{ backgroundColor: 'var(--np-accent-soft)', borderColor: 'var(--np-accent-border)' }}
        >
          <div>
            <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-accent-ink)' }}>Units Needed</div>
            <div className="text-lg font-extrabold">{totalBags.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-accent-ink)' }}>Cost / Acre</div>
            <div className="text-lg font-extrabold">${costPerAc.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase" style={{ color: 'var(--np-accent-ink)' }}>Total CAD</div>
            <div className="text-lg font-extrabold" style={{ color: 'var(--np-accent-ink)' }}>
              ${Math.round(totalSeedCost).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--np-muted)' }}>
          <Calculator className="w-3.5 h-3.5 flex-shrink-0" />
          <span>
            Based on {sCfg.seedsPerBag.toLocaleString()} seeds/unit standard bag size.
          </span>
        </div>
      </section>
    </div>
  );
};
