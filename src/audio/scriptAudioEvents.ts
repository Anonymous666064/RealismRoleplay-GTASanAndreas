/** CAEAudioUtility::GetBankAndSoundFromScriptSlotAudioEvent's whole-bank samples: AE_SCRIPT_BANK_FIRST (1800) to 1829
 * name a SCRIPT bank through gScriptBanksLookup (gta-reversed's; the iOS executable's at 0x10062a64c is the same), which
 * PreloadMissionAudio loads whole for ProcessMissionAudioEvent's mission-bank sounds. SND_BANK_SCRIPT_NULL is 291. */
export const SCRIPT_BANK_SAMPLE_FIRST=1800,SCRIPT_BANK_NULL=291;
export const SCRIPT_BANKS_LOOKUP:readonly number[]=[352,310,296,291,242,291,222,209,291,167,163,160,265,304,158,291,291,292,171,198,226,293,319,345,351,266,183,153,298,339];
/** The bank a whole-bank sample names, or undefined for any other sample. */
export function scriptBankOfSample(sample:number){return sample>=SCRIPT_BANK_SAMPLE_FIRST&&sample<SCRIPT_BANK_SAMPLE_FIRST+SCRIPT_BANKS_LOOKUP.length?SCRIPT_BANKS_LOOKUP[sample-SCRIPT_BANK_SAMPLE_FIRST]:undefined;}

/** AE_SCRIPT_SLOT_FIRST, the first sample a mission-audio slot plays one sound of (eAudioEvents.h). */
export const SCRIPT_SLOT_FIRST=2000;
/** SND_BANK_SCRIPT_FIRST (eSoundBank.h), and the sounds each script bank's samples are numbered in. */
export const SCRIPT_BANK_FIRST=147,SOUNDS_PER_BANK=200;
export const SCRIPT_SLOT_USE_CUSTOM=0xffff;
/** CAEAudioUtility::GetBankAndSoundFromScriptSlotAudioEvent (0x4D9CC0) for a sample that names one sound. The
 * samples below 2000 name a whole bank (the casino games' and the like), which no slot plays as one line. */
export function scriptSpeechSound(sample:number,index?:number){
 // The null-bank placeholder is slot-specific and must never be heard
 // through the listener fallback, which requests a line without a slot.
 if(sample===SCRIPT_SLOT_USE_CUSTOM){
  if(index===undefined||!Number.isInteger(index)||index<0||index>3)return undefined;
  return {bank:SCRIPT_BANK_NULL,sound:2*(index%2)};
 }
 if(!Number.isInteger(sample)||sample<SCRIPT_SLOT_FIRST)return undefined;
 const n=sample-SCRIPT_SLOT_FIRST;
 return {bank:SCRIPT_BANK_FIRST+Math.floor(n/SOUNDS_PER_BANK),sound:n%SOUNDS_PER_BANK};
}
