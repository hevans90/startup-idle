import {
  ManagerKeyValues,
  useInnovationStore,
} from "../../state/innovation.store";
import { usePrestigeStore } from "../../state/prestige.store";
import { Locked, Panel, Segmented } from "../../ui/console";
import { showProject } from "../../world/play/map-focus";
import ManagerRow from "./manager-row";
import { CultureDeckPanel } from "./culture-deck-panel";
import { Manual } from "../../ui/manual";

export const InnovationManagers = () => {
  const {
    innovation,
    unlocks,
    managers,
    assignManager,
    unassignManager,
    assignment,
    setAssignment,
  } = useInnovationStore();

  // OPENED BY THE HQ, both: never bought. @see grantFeatures
  const managersState = unlocks.managers;
  const employeeManagementState = unlocks.employeeManagement;
  const disableManagers = usePrestigeStore((s) => s.modifiers.disableManagers);

  return (
    <div data-hint="managers" className="w-full flex flex-col gap-6 select-none mt-2">
      {disableManagers && (
        <div className="border border-bad-line bg-bad-soft px-3 py-2 text-xs text-bad">
          <span className="font-semibold">Bootstrapped</span> — managers are
          disabled. Manager tiers have no effect while this keystone is
          allocated.
        </div>
      )}
      {/* LOCKED until the HQ stands. @see grantFeatures */}
      {!managersState?.unlocked && (
        <Locked needs="Managers need an office: build your Company HQ on the map" onShow={() => showProject("managers")} />
      )}

      {managersState?.unlocked && (
        <Panel
          title="Managers"
          help="Assign innovation to tier up managers"
          controls={
            <Manual>
              {/* (One or all, as hires are bought: each costs half as much again as the last, so ten at once are two hours' innovation.) */}
              <Segmented label="How many a press assigns" value={assignment === "max" ? "max" : "one"} onChange={(v) => setAssignment(v === "max" ? "max" : 1)}
                options={[{ value: "one", label: "×1" }, { value: "max", label: "Max", title: "As many as your innovation covers" }]} />
            </Manual>
          }
        >
          {ManagerKeyValues.map((managerName) => (
            <ManagerRow
              key={managerName}
              managerName={managerName}
              managerData={managers[managerName]}
              innovation={innovation}
              onAssign={() => assignManager(managerName)}
              onUnassign={() => unassignManager(managerName)}
            />
          ))}
        </Panel>
      )}

      {/* THE CULTURE DECK, its points from the managers' tiers. @see game/culture */}
      {employeeManagementState?.unlocked && <CultureDeckPanel />}

    </div>
  );
};
