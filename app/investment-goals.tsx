"use client";

import { useId } from "react";

export const investmentGoals = {
  retirement: { label: "Wohlstand im Alter", image: "/goal-retirement.webp" },
  car: { label: "Traumauto kaufen", image: "/goal-car.jpeg" },
  home: { label: "Eigenheim finanzieren", image: "/goal-home.webp" },
  travel: { label: "Weltreise machen", image: "/goal-travel.webp" },
} as const;
export type InvestmentGoal = keyof typeof investmentGoals;

export function GoalPicturePicker({value,onChange}:{value:InvestmentGoal;onChange:(value:InvestmentGoal)=>void}) {
  const groupName = useId();
  return <fieldset><legend className="mb-3 font-semibold text-[#173b64]">Wofür sparst du?</legend>
    <div className="grid grid-cols-2 gap-3">
      {Object.entries(investmentGoals).map(([key,goal])=><label key={key} className={`relative cursor-pointer overflow-hidden rounded-xl border-2 transition-colors focus-within:ring-2 focus-within:ring-[#40638d] focus-within:ring-offset-2 ${value===key?"border-[#40638d] bg-[#eef3f9]":"border-[#e1e8ed] bg-white"}`}>
        <input className="sr-only" type="radio" name={groupName} value={key} checked={value===key} onChange={()=>onChange(key as InvestmentGoal)}/>
        <img src={goal.image} alt="" className="h-24 w-full object-cover sm:h-28" loading="lazy"/>
        <span className="flex min-h-14 items-center justify-between gap-2 p-3 text-sm font-semibold text-[#173b64]">{goal.label}<span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${value===key?"border-[#40638d] bg-brand-action text-white":"border-[#b8c8d4]"}`}>{value===key?"✓":""}</span></span>
      </label>)}
    </div>
  </fieldset>;
}
