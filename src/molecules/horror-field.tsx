/** THE MENU'S OWN HORROR, as a setting: said what it is, and off here. What has been counted is kept. @see horrorOff */
import { setHorrorOff, useHorrorOff } from "../home/breaches";
import { Field, Toggle } from "../ui/console";

export function HorrorField() {
  const off = useHorrorOff();
  return (
    <Field label="Menu horror" hint="18+. The home menu can be broken into something disturbing, and it goes on in the game as the ten seals: threats of death, a thing that hates you, flicker. Off: none of it. No seal is asked for, gives anything or costs anything.">
      <Toggle label="Disturbing events, and the ten seals" on={!off} onChange={(on) => setHorrorOff(!on)} />
    </Field>
  );
}
