import React, { useState } from 'react';
import {
  Check,
  Coins,
  PackagePlus,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  VENDING_PRODUCTS,
  VENDING_UPGRADES,
  computePriceAppeal,
  getVendingDemandMultiplier,
  getVendingMaxCapacity,
  type CampusGameplayState,
  type VendingProductId,
  type VendingUpgradeId,
} from '../sim/gameplayStore';
import { soundFx } from '../services/soundFx';

interface VendingTycoonModalProps {
  gameplay: CampusGameplayState;
  initialMachineId?: string | null;
  onClose: () => void;
  onBuyMachine: (machineId: string) => void;
  onRestockSlot: (machineId: string, productId: VendingProductId, qty: number) => void;
  onSetSlotPrice: (machineId: string, productId: VendingProductId, nextPrice: number) => void;
  onBuyUpgrade: (machineId: string, upgradeId: VendingUpgradeId) => void;
  onCollectAllCash: () => void;
  onBuyPersonalSnack: (costNok: number) => void;
}

export const VendingTycoonModal: React.FC<VendingTycoonModalProps> = ({
  gameplay,
  initialMachineId,
  onClose,
  onBuyMachine,
  onRestockSlot,
  onSetSlotPrice,
  onBuyUpgrade,
  onCollectAllCash,
  onBuyPersonalSnack,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    initialMachineId && gameplay.vendingMachines.some((m) => m.id === initialMachineId)
      ? initialMachineId
      : gameplay.vendingMachines[0]?.id || 'vending_ankeret',
  );

  const selected =
    gameplay.vendingMachines.find((m) => m.id === selectedId) || gameplay.vendingMachines[0];
  const ownedCount = gameplay.vendingMachines.filter((m) => m.owned).length;
  const totalCashbox = gameplay.vendingMachines.reduce((acc, m) => acc + (m.owned ? m.cashboxNok : 0), 0);
  const totalEmpireRev = gameplay.vendingMachines.reduce((acc, m) => acc + m.totalRevenueNok, 0);

  const maxCap = selected ? getVendingMaxCapacity(selected) : 16;
  const demandMult = selected ? getVendingDemandMultiplier(selected) : 1;

  const getAppealBadge = (appeal: number) => {
    if (appeal >= 1.3) return { label: 'Hot Deal 🔥', cls: 'text-emerald-300 bg-emerald-500/20' };
    if (appeal >= 0.95) return { label: 'Fair Price', cls: 'text-sky-300 bg-sky-500/20' };
    if (appeal >= 0.6) return { label: 'Pricey', cls: 'text-amber-300 bg-amber-500/20' };
    return { label: 'Overpriced!', cls: 'text-rose-300 bg-rose-500/20' };
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border-2 border-emerald-400/50 bg-[#131b24] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0d141b] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-emerald-400" />
              <h2 className="text-lg font-black tracking-tight text-white">
                NTNU Vending Machine Tycoon
              </h2>
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                {ownedCount}/{gameplay.vendingMachines.length} Owned
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Stock snacks, optimize prices, upgrade hardware & collect live student NOK!
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-right">
              <div className="text-[10px] font-bold uppercase text-amber-300">Wallet</div>
              <div className="text-sm font-black text-white">{gameplay.nok} kr</div>
            </div>
            <button
              type="button"
              disabled={totalCashbox <= 0}
              onClick={() => {
                onCollectAllCash();
                soundFx.playCoin();
              }}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-slate-950 shadow hover:bg-emerald-400 disabled:opacity-40"
            >
              <Coins className="h-4 w-4" />
              Collect {totalCashbox} kr
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close Vending Tycoon"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Machine Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#101720] px-5 py-2.5">
          <div className="flex flex-wrap gap-1.5">
            {gameplay.vendingMachines.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  selected?.id === m.id
                    ? 'bg-emerald-500 text-slate-950'
                    : m.owned
                      ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:border-emerald-400'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                {m.owned ? '🟢' : '🔒'} {m.label}
                {m.owned && m.cashboxNok > 0 && (
                  <span className="ml-1.5 rounded bg-black/25 px-1.5 py-0.5 text-[10px]">
                    +{m.cashboxNok}kr
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="text-[11px] font-bold text-slate-400">
            Empire Revenue: <span className="text-emerald-300">{totalEmpireRev} kr</span>
          </div>
        </div>

        {/* Main Content */}
        {selected && (
          <div className="flex-1 overflow-y-auto p-5">
            {!selected.owned ? (
              <div className="mx-auto max-w-md rounded-2xl border border-slate-700 bg-slate-900/90 p-6 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-2xl">
                  🏪
                </div>
                <h3 className="text-lg font-black text-white">{selected.label}</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Location: {selected.location} · Student Foot Traffic: {selected.footTrafficMult.toFixed(2)}x
                </p>
                <p className="mt-3 text-xs text-slate-300">
                  Buy the franchise rights to this campus vending machine to earn passive NOK every time NTNU students grab drinks & snacks!
                </p>
                <button
                  type="button"
                  disabled={gameplay.nok < selected.purchasePriceNok}
                  onClick={() => {
                    onBuyMachine(selected.id);
                    soundFx.playCoin();
                  }}
                  className="mt-5 w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  {gameplay.nok >= selected.purchasePriceNok
                    ? `Buy Machine Franchise · ${selected.purchasePriceNok} kr`
                    : `Need ${selected.purchasePriceNok} kr (Have ${gameplay.nok} kr)`}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Left 2 Columns: Product Slots */}
                <div className="space-y-3 lg:col-span-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-white">
                        {selected.label} — Inventory & Pricing
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {selected.location} · Demand Multiplier:{' '}
                        <span className="font-bold text-emerald-300">{demandMult.toFixed(2)}x</span> · Max {maxCap}/slot
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onBuyPersonalSnack(30);
                        soundFx.playVending();
                      }}
                      className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                    >
                      🍫 Grab Snack (30 kr)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {selected.slots.map((slot) => {
                      const def = VENDING_PRODUCTS.find((p) => p.id === slot.productId)!;
                      const appeal = computePriceAppeal(slot.priceNok, def.defaultPriceNok);
                      const badge = getAppealBadge(appeal);
                      const profitPerUnit = slot.priceNok - def.wholesaleNok;
                      const fillQty = Math.max(0, maxCap - slot.stock);
                      const cost5 = Math.min(5, fillQty) * def.wholesaleNok;
                      const costFill = fillQty * def.wholesaleNok;

                      return (
                        <div
                          key={slot.productId}
                          className="rounded-xl border border-slate-700/90 bg-slate-900/90 p-3.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-extrabold text-white">{def.name}</div>
                              <div className="text-[11px] text-slate-400">
                                Cost: {def.wholesaleNok} kr · Margin:{' '}
                                <span className={profitPerUnit >= 0 ? 'text-emerald-300 font-bold' : 'text-rose-400 font-bold'}>
                                  {profitPerUnit >= 0 ? `+${profitPerUnit}` : profitPerUnit} kr
                                </span>
                              </div>
                            </div>
                            <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </div>

                          {/* Stock Bar */}
                          <div className="mt-2.5">
                            <div className="mb-1 flex justify-between text-[11px]">
                              <span className="text-slate-300">Stock: {slot.stock}/{maxCap}</span>
                              <span className="text-slate-400">Sold: {slot.soldCount}</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className={`h-full transition-all ${
                                  slot.stock <= 2 ? 'bg-rose-500' : 'bg-emerald-400'
                                }`}
                                style={{ width: `${Math.min(100, (slot.stock / maxCap) * 100)}%` }}
                              />
                            </div>
                          </div>

                          {/* Price Stepper */}
                          <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                            <span className="text-[11px] font-bold text-slate-300">Price</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onSetSlotPrice(
                                    selected.id,
                                    slot.productId,
                                    Math.max(def.minPriceNok, slot.priceNok - 4),
                                  )
                                }
                                className="h-6 w-6 rounded bg-slate-800 text-xs font-black text-white hover:bg-slate-700"
                              >
                                -
                              </button>
                              <span className="min-w-[44px] text-center text-xs font-black text-amber-300">
                                {slot.priceNok} kr
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onSetSlotPrice(
                                    selected.id,
                                    slot.productId,
                                    Math.min(def.maxPriceNok, slot.priceNok + 4),
                                  )
                                }
                                className="h-6 w-6 rounded bg-slate-800 text-xs font-black text-white hover:bg-slate-700"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Restock Buttons */}
                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              disabled={fillQty === 0 || gameplay.nok < cost5}
                              onClick={() => {
                                onRestockSlot(selected.id, slot.productId, Math.min(5, fillQty));
                                soundFx.playVending();
                              }}
                              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-slate-700 disabled:opacity-40"
                            >
                              <PackagePlus className="h-3.5 w-3.5 text-emerald-400" />
                              +{Math.min(5, fillQty)} ({cost5}kr)
                            </button>
                            <button
                              type="button"
                              disabled={fillQty === 0 || gameplay.nok < costFill}
                              onClick={() => {
                                onRestockSlot(selected.id, slot.productId, fillQty);
                                soundFx.playVending();
                              }}
                              className="rounded-lg bg-emerald-600/30 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-600/50 disabled:opacity-40"
                            >
                              Fill ({costFill}kr)
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Upgrades & Live Sales */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" /> Hardware Upgrades
                    </div>
                    <div className="space-y-2">
                      {VENDING_UPGRADES.map((u) => {
                        const has = selected.upgrades.includes(u.id);
                        return (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2"
                          >
                            <div>
                              <div className="text-xs font-bold text-white">{u.name}</div>
                              <div className="text-[10px] text-slate-400">{u.description}</div>
                            </div>
                            {has ? (
                              <span className="flex items-center gap-0.5 rounded bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-300">
                                <Check className="h-3 w-3" /> Installed
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={gameplay.nok < u.costNok}
                                onClick={() => {
                                  onBuyUpgrade(selected.id, u.id);
                                  soundFx.playCoin();
                                }}
                                className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                              >
                                {u.costNok} kr
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                      <TrendingUp className="h-3.5 w-3.5" /> Recent Campus Sales
                    </div>
                    {selected.recentSales.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Students are walking over to buy snacks — keep slots stocked!
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {selected.recentSales.slice(0, 6).map((sale, idx) => (
                          <div
                            key={`${sale.timeLabel}_${idx}`}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <span className="truncate text-slate-300">
                              <strong className="text-white">{sale.buyer}</strong> · {sale.item}
                            </span>
                            <span className="shrink-0 font-bold text-emerald-300">+{sale.nok} kr</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
