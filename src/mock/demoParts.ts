/**
 * Sample parts + their activity entries, built from the activity definitions. The app starts with them
 * (qaStore's initial state) and "Reset demo data" brings them back.
 */
import { staffIdOf } from '../domain/people'
import { approvedPlanDates, makeEntryId, plannedDateOwner } from '../domain'
import { deriveTechnicalCategory } from '../domain/timelineCatalog'
import type {
  Action,
  ActivityDefinition,
  ActivityEntry,
  DelayReason,
  Deviation,
  FieldDefinition,
  HistoryLog,
  ModelRecord,
  NgRound,
  PartAck,
  PartRecord,
  PartRelease,
  TemplateRow
} from '../domain'
import { addDays, followsMainPart, getFilteredData, resolveInstanceDates, evaluateCalculatedFields, evaluateConditionalRules, getMilestoneMrd, rowsFromActivityTable, rowsFromCount } from '../engine'
import { subTypeMrdKey } from '../domain/timelineCatalog'
import { rowsToStart, ruleExtra, stampSubmittedCells } from '../engine/rules'
import { newRowFor, reviewEntryState, reviewFields } from '../engine/rowReview'
import { sapTier2Rows } from './index'
import { inspectionShowcaseCases, otopShowcaseCases } from './otopShowcase'
import { SORA_SHOWCASE, SOR_CONF_SHOWCASE, SOR_CATEGORY_SETS, soraPpSorValues, soraValues, sorConfEntry } from './sorAdherenceShowcase'
import { APP_TODAY } from '../domain/today'
import { sampleIntakeAttrs } from './partIntakeFields'

const NOW = '2026-10-15T09:00:00Z'

interface DemoPartSeed {
  partNo: string
  partName: string
  model: string
  vendorName: string
  vendorCode: string
  department: string
  pic: string
  type: 'NewPart' | 'ECN'
  /** 'ack' = released + acknowledged, 'wait' = released, awaiting acknowledgement, 'none' = not released. */
  release: 'ack' | 'wait' | 'none'
  /** Just arrived and not released yet: only the PIC's own activities have been started (the vendor can't see it). */
  fresh?: boolean
  /** Bundled part: its main part number (same part name; the main part's data applies to it). */
  main?: string
  /** Sample data only for these activities (e.g. the Process audit examples); the part's other activities are not started. */
  only?: string[]
}

// Every sample part is Minda's (V1001), the vendor the Vendor persona stands for, so the vendor sees all the examples.
const DEMO_PARTS_BASE: DemoPartSeed[] = [

  { partNo: '31100-M74LD0', partName: 'Headlamp Assy LH', model: 'Swift', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Lighting', pic: 'Rahul Verma', type: 'NewPart', release: 'ack' },
  { partNo: '31100-M74LD1', partName: 'Headlamp Assy RH', model: 'Swift', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Lighting', pic: 'Rahul Verma', type: 'ECN', release: 'ack' },
  { partNo: '71811-M82P00', partName: 'Front Bumper Panel', model: 'Brezza', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '71811-M82P01', partName: 'Rear Bumper Panel', model: 'Brezza', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Anita Desai', type: 'NewPart', release: 'wait' },
  { partNo: '35520-M68P00', partName: 'Door Wiring Harness', model: 'Baleno', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Electrical', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '84701-M55R10', partName: 'Piston Pin', model: 'Dzire', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Engine', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '95100-M82P10', partName: 'Instrument Cluster Trim', model: 'Fronx', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Interior', pic: 'Anita Desai', type: 'ECN', release: 'ack' },
  { partNo: '39100-M74F00', partName: 'Door Weatherstrip', model: 'Grand Vitara', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Rahul Verma', type: 'NewPart', release: 'none' },
  // Pending release: new parts the PIC still has to review and release to the vendor.
  { partNo: '35650-M74T00', partName: 'Rear Combination Lamp LH', model: 'Swift', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Lighting', pic: 'Rahul Verma', type: 'NewPart', release: 'none', fresh: true },
  { partNo: '36010-M55R20', partName: 'Fog Lamp Wiring Harness', model: 'Dzire', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Electrical', pic: 'Rahul Verma', type: 'ECN', release: 'none', fresh: true },
  { partNo: '84701-M82P20', partName: 'Door Mirror Assy RH', model: 'Brezza', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Anita Desai', type: 'NewPart', release: 'none', fresh: true },
  { partNo: '15100-M68P30', partName: 'Fuel Pump Module', model: 'Baleno', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Engine', pic: 'Suresh Nair', type: 'NewPart', release: 'none', fresh: true },
  { partNo: '73800-M82P40', partName: 'Glove Box Assy', model: 'Fronx', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Interior', pic: 'Anita Desai', type: 'ECN', release: 'none', fresh: true },
  // Acknowledged parts whose vendor plan has dates outside the planned window ("Vendor Plan Received for Review").
  { partNo: '31100-M74LD2', partName: 'Headlamp Levelling Unit', model: 'Swift', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Lighting', pic: 'Rahul Verma', type: 'NewPart', release: 'ack' },
  { partNo: '71811-M82P02', partName: 'Side Cladding LH', model: 'Brezza', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '35520-M68P01', partName: 'Roof Wiring Harness', model: 'Baleno', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Electrical', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '84701-M55R11', partName: 'Connecting Rod Bolt', model: 'Dzire', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Engine', pic: 'Suresh Nair', type: 'ECN', release: 'ack' },
  { partNo: '95100-M82P11', partName: 'Centre Console Panel', model: 'Fronx', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Interior', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '39100-M74F01', partName: 'Door Sill Plate', model: 'Grand Vitara', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Rahul Verma', type: 'NewPart', release: 'ack' },
  // Acknowledged parts whose PPVT confirmation is under way and on time (Upcoming): see PPVT_SAMPLES.
  { partNo: '38500-M74K00', partName: 'Horn Assy High', model: 'Swift', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Electrical', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '35910-M74K10', partName: 'Tail Lamp Wiring Harness', model: 'Swift', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Electrical', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '82810-M82P30', partName: 'Outer Door Handle FR', model: 'Brezza', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '72330-M82P50', partName: 'Front Fender Liner RH', model: 'Brezza', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Body', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '17400-M55R30', partName: 'Fuel Filter Assy', model: 'Dzire', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Engine', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '12611-M55R40', partName: 'Timing Chain Guide', model: 'Dzire', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Engine', pic: 'Suresh Nair', type: 'ECN', release: 'ack' },
  { partNo: '74410-M82P40', partName: 'AC Centre Vent Louvre', model: 'Fronx', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Interior', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '74820-M82P60', partName: 'Cup Holder Assy', model: 'Fronx', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Interior', pic: 'Anita Desai', type: 'NewPart', release: 'ack' },
  { partNo: '36620-M68P40', partName: 'Engine Room Harness', model: 'Baleno', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Electrical', pic: 'Suresh Nair', type: 'NewPart', release: 'ack' },
  { partNo: '75111-M68P50', partName: 'Floor Mat Retainer Clip', model: 'Baleno', vendorName: 'Minda Industries', vendorCode: 'V1001', department: 'Interior', pic: 'Rahul Verma', type: 'NewPart', release: 'ack' }
]
/** Bundled parts of a main part in DEMO_PARTS_BASE: copies of it with their own part numbers. */
function bundle(main: string, partNos: string[]): DemoPartSeed[] {
  const m = DEMO_PARTS_BASE.find((p) => p.partNo === main)!
  return partNos.map((partNo) => ({ ...m, partNo, main }))
}
/** Parts for the Process audit examples (Minda, NP1, released and acknowledged). */
const PA_PART_LIST: [string, string, string, string, string][] = [
  ['82110-M74A10', 'Door Trim Panel FR LH', 'Swift', 'Interior', 'Rahul Verma'],
  ['82120-M74A10', 'Door Trim Panel FR RH', 'Swift', 'Interior', 'Rahul Verma'],
  ['37980-M74A20', 'Wiper Motor Assy FR', 'Swift', 'Electrical', 'Rahul Verma'],
  ['35810-M74A30', 'Tail Lamp Assy LH', 'Swift', 'Lighting', 'Rahul Verma'],
  ['84540-M74A40', 'Inner Mirror Assy', 'Swift', 'Interior', 'Rahul Verma'],
  ['75410-M74A50', 'Glove Box Lid', 'Swift', 'Interior', 'Rahul Verma'],
  ['37210-M74A60', 'Horn Assy Low', 'Swift', 'Electrical', 'Rahul Verma'],
  ['72110-M82B10', 'Front Grille Upper', 'Brezza', 'Body', 'Anita Desai'],
  ['72120-M82B20', 'Front Grille Lower', 'Brezza', 'Body', 'Anita Desai'],
  ['77210-M82B30', 'Roof Rail LH', 'Brezza', 'Body', 'Anita Desai'],
  ['77220-M82B30', 'Roof Rail RH', 'Brezza', 'Body', 'Anita Desai'],
  ['83910-M82B40', 'Door Weatherstrip FR LH', 'Brezza', 'Body', 'Anita Desai'],
  ['74310-M82B50', 'Centre Armrest Assy', 'Brezza', 'Interior', 'Anita Desai'],
  ['13780-M68C10', 'Air Cleaner Assy', 'Baleno', 'Engine', 'Suresh Nair'],
  ['15410-M68C20', 'Fuel Tank Strap', 'Baleno', 'Engine', 'Suresh Nair'],
  ['17710-M68C30', 'Radiator Hose Upper', 'Baleno', 'Engine', 'Suresh Nair'],
  ['33920-M68C40', 'Ignition Coil Assy', 'Baleno', 'Electrical', 'Suresh Nair'],
  ['09180-M55D10', 'Oil Seal Crank Front', 'Dzire', 'Engine', 'Suresh Nair'],
  ['11560-M55D20', 'Timing Chain Tensioner', 'Dzire', 'Engine', 'Suresh Nair'],
  ['36670-M55D30', 'Battery Cable Assy', 'Dzire', 'Electrical', 'Suresh Nair']
]
const PA_PARTS: DemoPartSeed[] = PA_PART_LIST.map(([partNo, partName, model, department, pic], i) => ({
  partNo, partName, model, vendorName: 'Minda Industries', vendorCode: 'V1001', department, pic, type: i % 4 === 3 ? 'ECN' : 'NewPart', release: 'ack', only: ['mpp-5']
}))
// 10 more OTOP status examples, all with the vendor (Vendor submit), each at a different step: see OTOP_VENDOR_SAMPLES.
const OTOP_PART_LIST: [string, string, string, string, string][] = [
  ['84210-M74E10', 'Combination Switch Assy', 'Swift', 'Electrical', 'Rahul Verma'],
  ['84220-M74E20', 'Hazard Switch', 'Swift', 'Electrical', 'Rahul Verma'],
  ['71410-M74E30', 'Front Bumper Bracket LH', 'Swift', 'Body', 'Rahul Verma'],
  ['36110-M82E10', 'Wiring Harness Floor', 'Brezza', 'Electrical', 'Anita Desai'],
  ['36120-M82E20', 'Wiring Harness Roof', 'Brezza', 'Electrical', 'Anita Desai'],
  ['72510-M82E30', 'Fender Liner FR LH', 'Brezza', 'Body', 'Anita Desai'],
  ['13240-M55E10', 'Throttle Body Assy', 'Dzire', 'Engine', 'Suresh Nair'],
  ['16510-M55E20', 'Fuel Pump Bracket', 'Dzire', 'Engine', 'Suresh Nair'],
  ['38610-M62E10', 'Wiper Blade FR RH', 'Fronx', 'Electrical', 'Rahul Verma'],
  ['38620-M62E20', 'Washer Tank Assy', 'Fronx', 'Electrical', 'Rahul Verma']
]
const OTOP_PARTS: DemoPartSeed[] = OTOP_PART_LIST.map(([partNo, partName, model, department, pic], i) => ({
  partNo, partName, model, vendorName: 'Minda Industries', vendorCode: 'V1001', department, pic, type: i % 5 === 4 ? 'ECN' : 'NewPart', release: 'ack', only: ['mpp-1']
}))
// OTOP showcase for the client: 12 parts of a model whose MPP MRD is still ahead, one per step of the flow, and 12 more
// to try things on (see otopShowcaseCases). PIC Rahul Verma, so they show under "Tagged to me".
const OTOP_SHOWCASE_LIST: [string, string, string][] = [
  ['84702-M99S10', 'Outside Mirror Assy LH', 'Body'],
  ['84701-M99S10', 'Outside Mirror Assy RH', 'Body'],
  ['35910-M99S20', 'LED Tail Lamp LH', 'Electrical'],
  ['35920-M99S20', 'LED Tail Lamp RH', 'Electrical'],
  ['71711-M99S30', 'Front Bumper Fascia', 'Body'],
  ['71811-M99S30', 'Rear Bumper Fascia', 'Body'],
  ['82811-M99S40', 'Flush Door Handle FR', 'Body'],
  ['82812-M99S40', 'Flush Door Handle RR', 'Body'],
  ['77211-M99S50', 'Roof Rail Garnish LH', 'Body'],
  ['77221-M99S50', 'Roof Rail Garnish RH', 'Body'],
  ['95411-M99S60', 'Climate Control Panel', 'Electrical'],
  ['33910-M99S70', 'Charging Port Lid Assy', 'Electrical'],
  // To try things on: three parts at each starting point.
  ['72321-M99T10', 'Wheel Arch Liner FR LH', 'Body'],
  ['72322-M99T10', 'Wheel Arch Liner FR RH', 'Body'],
  ['72323-M99T10', 'Wheel Arch Liner RR LH', 'Body'],
  ['77311-M99T20', 'Side Sill Garnish LH', 'Body'],
  ['77312-M99T20', 'Side Sill Garnish RH', 'Body'],
  ['77313-M99T20', 'Tailgate Spoiler', 'Body'],
  ['72411-M99T30', 'Cowl Top Cover', 'Body'],
  ['72412-M99T30', 'Bonnet Insulator', 'Body'],
  ['72413-M99T30', 'Front Fog Lamp Bezel', 'Electrical'],
  ['38311-M99T40', 'Rear Wiper Arm', 'Electrical'],
  ['38312-M99T40', 'Sunroof Deflector', 'Body'],
  ['38313-M99T40', 'Shark Fin Antenna', 'Electrical']
]
// Part inspection showcase: the same point cycle as OTOP, one part per step, and 6 to try things on (see
// inspectionShowcaseCases). PIC Rahul Verma.
const INSP_SHOWCASE_LIST: [string, string, string][] = [
  ['74511-M99U10', 'Battery Tray Bracket', 'Body'],
  ['74512-M99U10', 'Battery Cover Seal', 'Body'],
  ['11610-M99U20', 'Motor Mount Bracket FR', 'Engine'],
  ['11620-M99U20', 'Motor Mount Bracket RR', 'Engine'],
  ['33810-M99U30', 'Inverter Bracket', 'Electrical'],
  ['33820-M99U30', 'Charger Mounting Plate', 'Electrical'],
  ['17840-M99U40', 'Coolant Pipe Clamp', 'Engine'],
  ['36740-M99U40', 'Cable Harness Clip', 'Electrical'],
  ['72610-M99U50', 'Underbody Shield FR', 'Body'],
  ['72620-M99U50', 'Underbody Shield RR', 'Body'],
  ['83761-M99U60', 'Door Trim Insert LH', 'Interior'],
  ['83762-M99U60', 'Door Trim Insert RH', 'Interior'],
  // To try things on.
  ['73430-M99U70', 'Glove Box Damper', 'Interior'],
  ['75820-M99U70', 'Console Lid Hinge', 'Interior'],
  ['85111-M99U80', 'Seat Rail Cover LH', 'Interior'],
  ['85112-M99U80', 'Seat Rail Cover RH', 'Interior'],
  ['74711-M99U90', 'Floor Duct RR', 'Interior'],
  ['76211-M99U90', 'Pillar Garnish B LH', 'Interior']
]
const INSP_SHOWCASE_PARTS: DemoPartSeed[] = INSP_SHOWCASE_LIST.map(([partNo, partName, department]) => ({
  partNo, partName, model: 'e Vitara', vendorName: 'Minda Industries', vendorCode: 'V1001', department, pic: 'Rahul Verma', type: 'NewPart', release: 'ack', only: ['pp-11']
}))
// SOR Adherence showcase (client, Dec 15): a closed PP SOR and an SOR Adherence form at each step (see seedSoraShowcase).
const SORA_SHOWCASE_PARTS: DemoPartSeed[] = SORA_SHOWCASE.map(({ partNo, partName, department }) => ({
  partNo, partName, model: 'e Vitara', vendorName: 'Minda Industries', vendorCode: 'V1001', department, pic: 'Rahul Verma', type: 'NewPart', release: 'ack', only: ['pp-3', 'mpp-12']
}))
// SOR confirmation (PP SOR) showcase (client, Dec 15): one part per step of its point review (see seedSoraShowcase).
const SOR_CONF_PARTS: DemoPartSeed[] = SOR_CONF_SHOWCASE.map(({ partNo, partName, department }) => ({
  partNo, partName, model: 'e Vitara', vendorName: 'Minda Industries', vendorCode: 'V1001', department, pic: 'Rahul Verma', type: 'NewPart', release: 'ack', only: ['pp-3']
}))
const OTOP_SHOWCASE_PARTS: DemoPartSeed[] = OTOP_SHOWCASE_LIST.map(([partNo, partName, department]) => ({
  partNo, partName, model: 'e Vitara', vendorName: 'Minda Industries', vendorCode: 'V1001', department, pic: 'Rahul Verma', type: 'NewPart', release: 'ack', only: ['mpp-1']
}))
// 40 more parts that run every activity, each at a different step in each one (with the vendor, with the PIC, with
// the SIC, closed), so every activity has about 10 or more examples at each step of its flow: see STAGE_INDEX.
const STAGE_NAMES = ['Door Handle Outer FR', 'Door Handle Outer RR', 'Seat Belt Buckle', 'Sun Visor LH', 'Sun Visor RH', 'Roof Lining', 'Parcel Tray', 'Boot Lid Garnish', 'Fog Lamp LH', 'Fog Lamp RH',
  'Indicator Side Repeater', 'High Mount Stop Lamp', 'Ignition Switch', 'Power Window Switch', 'Speed Sensor', 'Oxygen Sensor', 'Coolant Reservoir', 'Engine Mount RH', 'Engine Mount LH', 'Timing Belt Cover',
  'Air Intake Duct', 'Oil Filter Bracket', 'Front Wheel Arch Liner', 'Rear Wheel Arch Liner', 'Cowl Top Panel', 'Bonnet Hinge LH', 'Bonnet Hinge RH', 'Tailgate Strut', 'Fuel Filler Lid', 'Mud Flap FR',
  'Dashboard Vent Centre', 'Gear Shift Knob', 'Steering Column Cover', 'Glove Box Latch', 'Cup Holder Rear', 'Door Pocket Liner', 'AC Control Panel', 'USB Charger Socket', 'Reverse Parking Sensor', 'Horn Assy High']
const STAGE_DEPTS = ['Lighting', 'Body', 'Electrical', 'Engine', 'Interior']
const STAGE_MODELS: [string, string][] = [['Swift', 'Rahul Verma'], ['Brezza', 'Anita Desai'], ['Baleno', 'Suresh Nair'], ['Dzire', 'Suresh Nair'], ['Fronx', 'Anita Desai']]
const STAGE_PARTS: DemoPartSeed[] = STAGE_NAMES.map((partName, k) => {
  const [model, pic] = STAGE_MODELS[k % STAGE_MODELS.length]
  return { partNo: `${40100 + k * 211}-M9S${String(k + 1).padStart(2, '0')}`, partName, model, vendorName: 'Minda Industries', vendorCode: 'V1001', department: STAGE_DEPTS[(k * 3) % STAGE_DEPTS.length], pic, type: k % 6 === 5 ? 'ECN' : 'NewPart', release: 'ack' }
})
// Client, Dec 18: parts from four more vendors, so Lessons learnt (vendor scorecards, heat map) has vendors to compare.
// The Vendor persona stays Minda's (FIXED_VENDOR_NAME): these parts are worked by MSIL's roles only. Each vendor has its
// own track record (VENDOR_SEND_BACK): Apex is never sent back, Bharat often, the others in between. Per vendor:
//   parts 1–4  every activity at a step of its flow (with the vendor, with MSIL, closed), as the stage parts (STAGE_INDEX);
//   part 5     a mix of steps, some activities not started;
//   part 6     a Part Inspection and an OTOP case of their own (VENDOR_SHOWCASE: NG, Non-OTOP …), the rest a mix;
//   part 7     acknowledged by the vendor, nothing started yet;
//   part 8     released to the vendor, not acknowledged yet (Apex: just arrived, not released).
const OTHER_VENDORS: [string, string][] = [['V1002', 'Apex Castings'], ['V1003', 'Bharat Fasteners'], ['V1004', 'Crest Polymers'], ['V1005', 'Deccan Springs']]
const OTHER_VENDOR_NAMES = ['Brake Pedal Bracket', 'Clutch Pedal Bracket', 'Seat Rail LH', 'Seat Rail RH', 'Wiper Arm FR', 'Wiper Linkage', 'Radiator Grille', 'Rear Spoiler',
  'Door Check Link', 'Bonnet Latch', 'Boot Latch', 'Window Regulator FR', 'Window Regulator RR', 'Horn Bracket', 'Battery Tray', 'Battery Clamp',
  'Exhaust Hanger', 'Heat Shield Floor', 'Fuel Tank Strap', 'Spare Wheel Carrier', 'Jack Holder', 'Tow Hook', 'Seat Recliner Spring', 'Valve Spring',
  'Clutch Return Spring', 'Hood Gas Spring', 'Door Trim Clip', 'Wheel Cap', 'Mirror Cover LH', 'Mirror Cover RH', 'Roof Rail LH', 'Roof Rail RH']
const OTHER_VENDOR_PARTS: DemoPartSeed[] = OTHER_VENDORS.flatMap(([vendorCode, vendorName], v) => Array.from({ length: 8 }, (_, k) => {
  const i = v * 8 + k
  const [model, pic] = STAGE_MODELS[i % STAGE_MODELS.length]
  const base = { partNo: `${50300 + i * 137}-M7V${String(i + 1).padStart(2, '0')}`, partName: OTHER_VENDOR_NAMES[i], model, vendorName, vendorCode, department: STAGE_DEPTS[i % STAGE_DEPTS.length], pic, type: i % 7 === 6 ? 'ECN' as const : 'NewPart' as const, release: 'ack' as const }
  if (k === 6) return { ...base, only: [] }
  if (k === 7) return v === 0 ? { ...base, release: 'none' as const, fresh: true } : { ...base, release: 'wait' as const, only: [] }
  return base
}))
/** Another vendor's part: vendor 0–3 (OTHER_VENDORS), part 0–7. */
const otherPart = (v: number, k: number) => OTHER_VENDOR_PARTS[v * 8 + k].partNo
/** Per vendor (part 6, and Bharat's part 5): the Part Inspection and OTOP showcase case it shows (inspectionShowcaseCases /
 *  otopShowcaseCases; -1 = none). Only cases that hold against the part's own MRD (an "on plan" OTOP case needs a later MRD). */
const VENDOR_SHOWCASE: [string, number, number][] = [
  [otherPart(0, 5), 6, -1], // Apex: all NG points closed, inspection OK (its OTOP stays a plain sample)
  [otherPart(1, 5), 3, 6], // Bharat: NG, re-inspection open · Non-OTOP, closure awaiting MSIL
  [otherPart(1, 4), 9, 9], // Bharat: NG, closure rejected · Non-OTOP, action plan sent back
  [otherPart(2, 5), 5, 5], // Crest: NG, plan accepted · Non-OTOP, plan sent (round 2 open)
  [otherPart(3, 5), 1, 7]  // Deccan: first inspection OK · Non-OTOP, plan accepted
]
/** Per vendor: how its submitted forms fare — 'never' (always first time right), 'often' (submitted ones sent back). */
const VENDOR_SEND_BACK: Record<string, 'never' | 'often'> = { 'Apex Castings': 'never', 'Bharat Fasteners': 'often' }
/** A stage part's position (0–39): it decides the part's step in each activity. */
const STAGE_INDEX = new Map<string, number>([
  ...STAGE_PARTS.map((p, k): [string, number] => [p.partNo, k]),
  // Other vendors' first four parts follow on (40–55).
  ...OTHER_VENDORS.flatMap((_, v) => [0, 1, 2, 3].map((k): [string, number] => [otherPart(v, k), 40 + v * 4 + k]))
])
const DEMO_PARTS: DemoPartSeed[] = [
  ...DEMO_PARTS_BASE,
  // Bundling: colour / variant part numbers bundled with a main part. Same part name, vendor, PIC and model as the main
  // part; the main part's data applies to them, so each activity is worked once (one of them has its own data).
  ...bundle('31100-M74LD0', ['31100-M74LD0-ZCD', '31100-M74LD0-ZJ3']),
  ...bundle('71811-M82P00', ['71811-M82P00-ZNC', '71811-M82P00-ZQN', '71811-M82P00-ZMV']),
  ...bundle('84701-M55R10', ['84701-M55R10-A01']),
  // 20 more Process audit examples, all with the PIC (PIC data entry): see PROCESS_AUDIT_SAMPLES.
  ...PA_PARTS,
  // 10 more OTOP status examples, all with the vendor (Vendor submit): see OTOP_VENDOR_SAMPLES.
  ...OTOP_PARTS,
  // OTOP showcase for the client: one part per step of the flow (see seedOtopShowcase).
  ...OTOP_SHOWCASE_PARTS,
  ...INSP_SHOWCASE_PARTS,
  ...SORA_SHOWCASE_PARTS,
  ...SOR_CONF_PARTS,
  // 40 parts spread over every step of every activity: see STAGE_INDEX.
  ...STAGE_PARTS,
  // Other vendors' parts (Lessons learnt comparisons): see OTHER_VENDORS.
  ...OTHER_VENDOR_PARTS,
]
/** The bundled part in the sample that has its own data for one activity (the rest follow their main part). */
const OWN_DATA_PART = '71811-M82P00-ZQN'

/** A plausible value for one field. `n` varies the pick between parts/fields so the lists look mixed. */
function sampleValue(field: FieldDefinition, n: number, mrd: string, partNo: string): any {
  const opts = field.options ?? []
  switch (field.type) {
    case 'yesNo':
      return n % 7 === 3 ? 'N' : 'Y'
    case 'dropdown':
      return opts.length ? opts[n % opts.length] : ''
    case 'multiSelect':
      return opts.length ? [opts[n % opts.length]] : []
    case 'number':
      return 5 + (n % 20)
    case 'percent':
      return 80 + (n % 21)
    case 'date':
      return addDays(mrd, -12 + (n % 15))
    case 'longText':
      return `Sample note for ${partNo}`
    case 'file':
      return `evidence_${partNo}.pdf`
    case 'flag':
      return n % 5 === 0
    case 'table': {
      const cols = field.columns ?? []
      return [0, 1].map((r) =>
        Object.fromEntries(
          cols.map((c, ci) => {
            const k = n + r + ci
            const o = c.options ?? []
            const v =
              c.type === 'dropdown' ? (o.length ? o[k % o.length] : '')
              : c.type === 'number' ? 2 + (k % 8)
              : c.type === 'date' ? addDays(mrd, -8 + (k % 10))
              : `${c.label} ${r + 1}`
            return [c.key, v]
          })
        )
      )
    }
    default:
      return `${field.label} – sample ${1 + (n % 3)}`
  }
}

/**
 * Sample values follow the activity's own checks (client, Dec 16: old cases opened with today's rules must agree):
 * "A + B must equal C" on fields, and the date checks — not in the future, "end on or after start", "start before end".
 */
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
export function settleSample(def: ActivityDefinition, values: Record<string, any>, today = APP_TODAY): void {
  const rules = def.validationRules ?? []
  const has = (v: unknown) => v !== undefined && v !== null && v !== ''
  for (const r of rules) {
    if (r.scope !== 'fields' || (r.type && r.type !== 'sum') || r.op !== '=' || r.right.length !== 1 || r.right[0].includes('.')) continue
    const right = def.fields.find((f) => f.key === r.right[0])
    // "table.column" adds the column over the table's rows.
    const valueOf = (k: string) => {
      if (!k.includes('.')) return Number(values[k]) || 0
      const [t, c] = k.split('.')
      return (Array.isArray(values[t]) ? values[t] : []).reduce((n: number, row: Record<string, any>) => n + (Number(row?.[c]) || 0), 0)
    }
    const sum = r.left.reduce((t, k) => t + valueOf(k), 0)
    if (!r.left.some((k) => (k.includes('.') ? Array.isArray(values[k.split('.')[0]]) : has(values[k])))) continue
    if (right && right.source !== 'calculated' && !right.calc && right.enteredBy !== 'System') values[r.right[0]] = sum
    else if (!r.left.some((k) => k.includes('.'))) {
      const last = r.left[r.left.length - 1]
      values[last] = Math.max(0, (Number(values[r.right[0]]) || 0) - (sum - (Number(values[last]) || 0)))
    }
  }
  const dateRules = rules.filter((r) => r.scope === 'fields' && r.field && (r.type === 'compare' || r.type === 'notFuture' || r.type === 'requires'))
  for (let pass = 0; pass < 8; pass++) {
    let changed = false
    for (const r of dateRules) {
      const k = r.field!
      const v = values[k]
      if (r.type === 'requires') {
        if (has(v) && r.requiresField && !has(values[r.requiresField])) { values[r.requiresField] = isDay(v) ? addDays(v, -1) : v; changed = true }
        continue
      }
      if (!isDay(v)) continue
      if (r.type === 'notFuture') {
        if (v > today) { values[k] = today; changed = true }
        continue
      }
      const o = r.compareTo?.kind === 'field' ? values[(r.compareTo as { key: string }).key] : undefined
      if (!isDay(o)) continue
      const ok = r.op === '>=' ? v >= o : r.op === '>' ? v > o : r.op === '<=' ? v <= o : r.op === '<' ? v < o : true
      if (!ok) { values[k] = r.op === '>' ? addDays(o, 1) : r.op === '<' ? addDays(o, -1) : o; changed = true }
    }
    if (!changed) break
  }
}

/** The one check row of a form (e.g. the OT check): the filler's date on time (before the MRD), OK-type statuses;
 *  MSIL's side (its status and verification date) only once the form is approved. */
function checkRow(f: FieldDefinition, approved: boolean, mrd: string, lastPlanned?: string): Record<string, any> {
  let day = addDays(mrd, -15) < APP_TODAY ? addDays(mrd, -15) : addDays(APP_TODAY, -3)
  if (lastPlanned && lastPlanned < day) day = lastPlanned
  const row: Record<string, any> = {}
  for (const c of f.columns ?? []) {
    if (c.calc || c.autoFill || c.enteredBy === 'System') continue
    const by = c.enteredBy ?? f.enteredBy
    if (by !== 'Vendor' && !(approved && by === 'PIC')) continue
    if (c.type === 'date') row[c.key] = by === 'Vendor' ? day : addDays(day, 2)
    else if (c.type === 'dropdown') row[c.key] = (c.options ?? [])[0] ?? ''
    else if (c.type === 'text' && c.required) row[c.key] = 'No ECN'
  }
  return row
}

/** "A + B + C = Total" on each row of a table: the last part takes what is left (or the total grows to the sum). */
export function settleTableSums(def: ActivityDefinition, values: Record<string, any>): void {
  for (const r of def.validationRules ?? []) {
    if (r.scope === 'fields' || (r.type && r.type !== 'sum') || r.op !== '=' || r.right.length !== 1 || !r.left.length) continue
    const rows: Record<string, any>[] = Array.isArray(values[r.scope.tableField]) ? values[r.scope.tableField] : []
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const total = Number(row[r.right[0]]) || 0
      const sum = r.left.reduce((t, k) => t + (Number(row[k]) || 0), 0)
      if (sum === total) continue
      const last = r.left[r.left.length - 1]
      const others = sum - (Number(row[last]) || 0)
      if (others <= total) row[last] = total - others
      else row[r.right[0]] = sum
    }
  }
}

/**
 * The sample values of one generic case (scenario 0 approved, 1 submitted, 2 sent back, 3 draft = the form's first
 * half), made to agree with the activity's rules: dates in order and on time, flow tables empty, sums matching,
 * calculated values worked out, hidden fields dropped.
 */
function genericValues(def: ActivityDefinition, part: PartRecord, mrd: string, n: number, scenario: number, entries: ActivityEntry[]): Record<string, any> {
  let values: Record<string, any> = {}
  def.fields.forEach((f, fi) => {
    if (f.dataOnly) return // fed by the system, not entered
    // Draft = the first half of the form, in order (a later step's date never before an earlier one's).
    if (scenario === 3 && fi >= Math.ceil(def.fields.length / 2)) return
    values[f.key] = sampleValue(f, n + fi, mrd, part.partNo)
  })
  // Derived tables: SAP rows, or rows taken from the earlier activity's table (PP04 is built before PP05).
  for (const f of def.fields) {
    const d = f.derivedRows
    if (!d || !(f.key in values)) continue
    // Derived columns replace the generated sample cells; the other columns keep their sample values.
    const sample: Record<string, any>[] = Array.isArray(values[f.key]) ? values[f.key] : []
    let incoming: Record<string, any>[]
    if (d.from === 'sap') {
      incoming = sapTier2Rows(part.partNo)
    } else if (d.from === 'count') {
      // Keep the sample counts small and consistent: agree + disagree = total, 1–2 disagreed points per category.
      const srcRows: Record<string, any>[] = Array.isArray(values[d.fieldKey]) ? values[d.fieldKey] : []
      srcRows.forEach((r, i) => {
        r.total = 5
        r.disagree = (i % 2) + 1
        r.agree = 5 - r.disagree
      })
      incoming = rowsFromCount(srcRows, d)
    } else {
      const src = entries.find((e) => e.activityId === d.activityId && e.partNo === part.partNo)?.values[d.fieldKey]
      incoming = rowsFromActivityTable(src, d.where, { code: 'code', name: 'name' })
    }
    values[f.key] = incoming.map((r, i) => ({ ...(sample[i % Math.max(sample.length, 1)] ?? {}), ...r }))
  }
  // Client, Dec 16: planned dates in the form's order, one after the other, before the MRD; each actual on its
  // planned date (never after today) — a generic sample is on time; the late cases have their own examples.
  {
    const planned = def.fields.filter((f) => f.type === 'date' && /planned/.test(f.key) && f.key in values)
    // Ending before the activity's own target (e.g. OT: MRD − 60 days), else MRD − 5.
    const target = Number((def.parameters ?? []).find((x) => x.key === 'target_days')?.value) || 0
    const last = addDays(mrd, -target - 5)
    planned.forEach((f, i) => { values[f.key] = addDays(last, -(planned.length - 1 - i) * 4) })
    for (const f of def.fields) {
      if (f.type !== 'date' || !/actual/.test(f.key) || !(f.key in values)) continue
      const p = values[f.key.replace('actual', 'planned')] ?? values[f.key.replace('_actual_date', '_planned_date')]
      if (typeof p === 'string') values[f.key] = p < APP_TODAY ? p : addDays(APP_TODAY, -1)
    }
  }
  // Client, Dec 16: tables the flow builds itself (review points, next rounds, delay reasons) start empty — random rows
  // there made no sense against today's rules (a "round 7" with a rejected closure on a part never sent back). A
  // check row (one per form, e.g. the OT check) gets the filler's on-time date and status; MSIL's side once approved.
  for (const f of def.fields) {
    if (f.type !== 'table' || !(f.key in values) || f.derivedRows) continue
    const host = (!!(f.showUnderGroupsOf || f.showUnderGroupsOfElse) && f.maxRows === 1 && !f.nextRow) || (f.maxRows === 1 && f.minRows === 1 && !f.rowReview)
    if (host) values[f.key] = [checkRow(f, scenario === 0, mrd, def.fields.filter((x) => x.type === 'date' && /planned/.test(x.key)).map((x) => values[x.key]).filter((v): v is string => typeof v === 'string').pop())]
    else if (f.rowReview || f.nextRow || f.minRows) values[f.key] = []
  }
  // Make the random sample numbers satisfy the activity's sum rules so sample parts open without warnings.
  for (const rule of def.validationRules ?? []) {
    if (rule.scope === 'fields') {
      if (rule.op === '<=' && rule.left.length === 1 && rule.right.length === 1 && !rule.left[0].includes('.') && !rule.right[0].includes('.')) {
        const cap = Number(values[rule.right[0]])
        if (Number.isFinite(cap) && Number(values[rule.left[0]]) > cap) values[rule.left[0]] = cap
      }
    } else {
      const rows: Record<string, any>[] = Array.isArray(values[rule.scope.tableField]) ? values[rule.scope.tableField] : []
      if (rule.op === '=' && rule.right.length === 1 && rule.left.length >= 1) {
        for (const r of rows) {
          const last = rule.left[rule.left.length - 1]
          const others = rule.left.slice(0, -1).reduce((t, k) => t + (Number(r[k]) || 0), 0)
          r[last] = Math.max(0, (Number(r[rule.right[0]]) || 0) - others)
        }
      }
    }
  }
  // Client, Dec 18: where a deviation was raised, its approval status in a realistic mix (half approved, a third pending,
  // the rest rejected) — the plain sample gave nearly every raised deviation "Rejected".
  for (const f of def.fields) {
    const ins = f.insight
    if (ins?.kind !== 'deviation') continue
    for (const k of ins.statusFields ?? []) {
      if (!(k in values) || values[f.key] !== ins.raisedValue) continue
      const opts = def.fields.find((x) => x.key === k)?.options ?? []
      const pending = opts.find((o) => o !== ins.approvedValue && o !== ins.rejectedValue)
      const x = (n * 7) % 10
      values[k] = x < 5 ? ins.approvedValue ?? values[k] : x < 8 ? pending ?? values[k] : ins.rejectedValue ?? values[k]
    }
  }
  settleSample(def, values)
  values = evaluateCalculatedFields(def, values, part, mrd)
  // Drop values of hidden fields; repeat because hiding one field can hide fields that depend on it.
  for (let pass = 0; pass < 4; pass++) {
    const cond = evaluateConditionalRules(def.fields, values)
    // Only entered values a rule hides (calculated and "not on the form" fields stay: other rules read them).
const hidden = def.fields.filter((f) => cond[f.key] && !cond[f.key].visible && f.key in values && !f.hiddenFromForm && f.source !== 'calculated')
    if (hidden.length === 0) break
    for (const f of hidden) delete values[f.key]
  }
  // Client, Dec 16: the SOR confirmation's points follow their review (startReview / decideRow), with real points;
  // random decisions on them showed points "sent back" on forms that were approved.
  if (def.id === 'pp-3' && reviewFields(def).length) {
    values = sorConfEntry(def, {
      partNo: part.partNo, partName: part.partName, department: part.department, note: '',
      categories: SOR_CATEGORY_SETS[n % SOR_CATEGORY_SETS.length],
      step: scenario === 0 ? 'approved' : scenario === 1 ? 'pic' : scenario === 2 ? 'picSentBack' : 'ready'
    }, '2026-10-13').values
  }
  return values
}

export interface DemoData {
  parts: PartRecord[]
  entries: ActivityEntry[]
  partReleases: PartRelease[]
  partAcks: PartAck[]
  delayReasons: DelayReason[]
  /** Models with sample-adjusted dates (so some activities are late). Replace the store's models on load. */
  models: ModelRecord[]
}

export function buildDemoData(
  activities: ActivityDefinition[],
  templateRows: TemplateRow[],
  baseModels: ModelRecord[]
): DemoData {
  // Swift is already well into PP in the sample, so its PP sub-type dates have passed and its activities run late.
  const models: ModelRecord[] = baseModels.map((m) =>
    m.name === 'Swift' && (m.mrds.PP ?? '') >= '2026-10-20' // only once: skip if already shifted by an earlier load
      ? { ...m, mrds: Object.fromEntries(Object.entries(m.mrds).map(([k, v]) => [k, k === 'PP' || k.startsWith('PP:') ? addDays(v, -14) : v])) }
      : m
  )
  const parts: PartRecord[] = DEMO_PARTS.map((p, idx) => {
    const rec: PartRecord = {
      partNo: p.partNo,
      partName: p.partName,
      model: p.model,
      vendorCode: p.vendorCode,
      vendorName: p.vendorName,
      department: p.department,
      section: 'NP1',
      pic: p.pic,
      type: p.type,
      // Part numbers come from ENOVIA; some arrive through the SAP feed, so the sample mixes both.
      origin: idx % 3 === 0 ? 'SAP' : 'ENOVIA',
      attrs: { ...sampleIntakeAttrs(p.partNo, idx), qa_pic_staff_id: staffIdOf(p.pic) },
      // Arrival in EPMP: the new (not released) parts came in 2–15 days ago, the rest well before.
      receivedAt: p.fresh ? addDays('2026-10-15', -[12, 3, 9, 2, 15][Math.max(0, idx - 8) % 5]) : addDays('2026-09-20', -(idx % 4))
    }
    return { ...rec, technicalCategory: deriveTechnicalCategory(rec) }
  })
  // Bundling: a bundled part carries its main part's attributes, with the main part number and a shared bundle number
  // (also set on the main part).
  for (const seed of DEMO_PARTS) {
    if (!seed.main) continue
    const main = parts.find((x) => x.partNo === seed.main)
    const p = parts.find((x) => x.partNo === seed.partNo)
    if (!main || !p) continue
    const bundleNo = `BND-${seed.main}`
    main.attrs = { ...main.attrs, bundling_part_number: bundleNo }
    p.attrs = { ...main.attrs, main_part_number: seed.main, bundling_part_number: bundleNo }
    p.receivedAt = main.receivedAt
  }
  const partReleases: PartRelease[] = []
  const partAcks: PartAck[] = []
  DEMO_PARTS.forEach((p, i) => {
    if (p.release === 'none') return
    // A bundled part is released and acknowledged with its main part.
    const idx = p.main ? DEMO_PARTS.findIndex((x) => x.partNo === p.main) : i
    // Acknowledged on different days, so some vendors are inside their 15-day planning time and some past it.
    const ackOn = addDays('2026-10-05', -((idx * 5) % 18))
    partReleases.push({ id: `rel-${p.partNo}`, partNo: p.partNo, released: true, by: p.pic, byRole: 'PIC', at: `${addDays(ackOn, -1)}T10:00:00Z` })
    if (p.release === 'ack') {
      partAcks.push({ id: `ack-${p.partNo}`, partNo: p.partNo, status: 'Acknowledged', by: p.vendorName, byRole: 'Vendor', at: `${ackOn}T09:00:00Z` })
    }
  })

  const entries: ActivityEntry[] = []
  const actById = new Map(activities.map((a) => [a.id, a]))
  parts.forEach((part, pi) => {
    // Bundled parts have no entries of their own: they show their main part's.
    if (DEMO_PARTS[pi].main) return
    const model = models.find((m) => m.name === part.model)
    templateRows
      .filter((r) => r.section === part.section)
      .forEach((row, ri) => {
        const def = actById.get(row.activityId)
        if (!def) return
        // A part seeded for some activities only (e.g. the Process audit examples): the rest are not started.
        if (DEMO_PARTS[pi].only && !DEMO_PARTS[pi].only!.includes(row.activityId)) return
        // SOR Adherence follows the part's closed PP SOR: only its showcase parts have examples (seedSoraShowcase).
        if (row.activityId === 'mpp-12') return
        // Client, Dec 15: a shared screen (rows another role works on, e.g. the vendor's observations in the PIC's
        // audit) has its own examples; generic sample rows would not follow its review states (rows "with the
        // vendor" holding random decisions, a send-back by a role not in its flow). The rest are not started.
        if (!DEMO_PARTS[pi].only && reviewFields(def).some((f) => f.enteredBy && f.enteredBy !== def.flow.steps[0]?.role)) return
        // Scenario cycles so every part shows a mix of states.
        let scenario = (pi + ri) % 5 // 0 approved, 1 submitted, 2 sent back, 3 draft, 4 untouched
        // A stage part: with the filler (draft / sent back), with the PIC, or closed, in turn across the parts.
        const sk = STAGE_INDEX.get(part.partNo)
        if (sk !== undefined) {
          // PPVT and Process audit have their own examples (seedStageCustom).
          if (row.activityId === 'sop-15d' || row.activityId === 'mpp-5') return
          const steps = def.flow.steps.length
          const turn = (sk + ri) % (steps > 1 ? 3 : 2)
          scenario = steps > 1 ? (turn === 0 ? (sk % 2 ? 2 : 3) : turn === 1 ? 1 : 0) : (turn === 0 ? 3 : 0)
        }
        // Other vendors' track records (OTHER_VENDORS): Apex's sent-back forms are approved first time, Bharat's submitted ones sent back.
        const sb = VENDOR_SEND_BACK[part.vendorName]
        if (sb === 'never' && scenario === 2) scenario = 0
        if (sb === 'often' && scenario === 1) scenario = 2
        if (scenario === 4) return
        const mrd = getMilestoneMrd(model, row.subType ? subTypeMrdKey(row.milestoneId, row.subType) : row.milestoneId) ?? '2026-10-24'
        const vendorFlow = def.flow.steps[0]?.role === 'Vendor'
        // Not released yet: the vendor has done nothing; the PIC's own activities are only started (draft).
        if (DEMO_PARTS[pi].fresh && (vendorFlow || scenario !== 3)) return
        let values = genericValues(def, part, mrd, pi * 3 + ri, scenario, entries)

        const history: HistoryLog[] = []
        let validationState: ActivityEntry['validationState'] = 'Draft'
        let step = 0
        const stepsN = def.flow.steps.length
        // The approvals after the entry, in the flow's order (client, Dec 16: the PIC first, then the SIC, then the DPM).
        const approvals = (upTo: number, last: string) => def.flow.steps.slice(1, upTo).map((st, k, all) => ({
          timestamp: `${addDays(last, k - all.length)}T${String(10 + k).padStart(2, '0')}:00:00Z`, persona: st.role, ...(st.role === 'PIC' ? { actorName: part.pic } : {}), action: 'Approved'
        }) as HistoryLog)
        if (scenario === 0) {
          validationState = 'Approved'
          step = stepsN - 1
          // Spread the completion dates over the past weeks (so progress-over-time charts have a shape).
          const done = addDays('2026-10-14', -(((pi * 7 + ri * 3) % 28) + 1))
          history.push({ timestamp: `${addDays(done, -3)}T10:00:00Z`, persona: vendorFlow ? 'Vendor' : 'PIC', ...(vendorFlow ? {} : { actorName: part.pic }), action: 'Submitted' })
          history.push(...approvals(stepsN, done))
          if (stepsN === 1) history.push({ timestamp: `${done}T10:00:00Z`, persona: 'PIC', actorName: part.pic, action: 'Approved' })
        } else if (scenario === 1 && vendorFlow) {
          validationState = 'Submitted'
          step = 1
          history.push({ timestamp: '2026-10-13T10:00:00Z', persona: 'Vendor', action: 'Submitted' })
        } else if (scenario === 2 && vendorFlow) {
          validationState = 'Sent back'
          history.push({ timestamp: '2026-10-12T10:00:00Z', persona: 'Vendor', action: 'Submitted' })
          history.push({ timestamp: '2026-10-13T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Sent back', comment: 'Please re-check the values and resubmit.' })
        } else if (scenario === 1 && stepsN > 1) {
          // The PIC's own form, submitted: waiting for the PIC's approval, the SIC's or the DPM's, in turn across parts.
          validationState = 'Submitted'
          step = 1 + ((pi + ri) % (stepsN - 1))
          history.push({ timestamp: '2026-10-11T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Submitted' })
          history.push(...approvals(step, '2026-10-13'))
        } else if (scenario === 2 && pi % 2 === 0 && stepsN > 2) {
          // The PIC's own form the SIC returned to the PIC for correction (the SIC's "Returned to PIC").
          validationState = 'Sent back'
          step = 0
          history.push({ timestamp: '2026-10-10T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Submitted' })
          history.push({ timestamp: '2026-10-11T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Approved' })
          history.push({ timestamp: '2026-10-12T15:00:00Z', persona: 'SIC', action: 'Sent back', comment: 'Please correct and confirm again.' })
        } else if (scenario === 1 || scenario === 2) {
          // Approved by everyone, so the list stays varied.
          validationState = 'Approved'
          step = stepsN - 1
          history.push({ timestamp: '2026-10-06T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Submitted' })
          history.push(...approvals(stepsN, '2026-10-09'))
          if (stepsN === 1) history.push({ timestamp: '2026-10-09T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Approved' })
        }
        // The SOR confirmation's points carry their own review state (genericValues): the form follows it.
        if (reviewFields(def).length && def.id === 'pp-3') {
          validationState = reviewEntryState(def, values) ?? validationState
          if (validationState === 'Draft' || validationState === 'Sent back') step = 0
        }
        entries.push({
          id: makeEntryId(row.id, part.partNo),
          templateRowId: row.id,
          activityId: row.activityId,
          partNo: part.partNo,
          values,
          validationState,
          history,
          currentStepIndex: step,
          updatedAt: NOW,
          updatedBy: validationState === 'Submitted' || validationState === 'Draft' ? (vendorFlow ? 'Vendor' : 'PIC') : 'PIC'
        })
      })
  })

  const delayReasons = seedExceptions(entries, parts)
  // Vendor planning samples: one part fully planned (approved), one part half planned with dates outside the window
  // waiting for the PIC and one sent back.
  const REMARKS = ['Tool modification at sub-supplier', 'Raw material delay (import)', 'Die trial rescheduled', 'Sub-supplier capacity constraint', 'Drawing revision under discussion']
  const planPart = (partNo: string, mode: 'full' | 'partial' | 'review', nth = 0) => {
    const part = parts.find((p) => p.partNo === partNo)
    const model = models.find((m) => m.name === part?.model)
    if (!part) return
    let k = 0
    for (const row of templateRows) {
      if (row.section !== part.section) continue
      const def = actById.get(row.activityId)
      if (!def || plannedDateOwner(def) !== 'Vendor') continue
      // Every vendor activity of the part is planned, so create the entry where none exists yet.
      const id = makeEntryId(row.id, partNo)
      let e = entries.find((x) => x.id === id)
      if (e?.notApplicable) continue
      if (!e) {
        e = { id, templateRowId: row.id, activityId: row.activityId, partNo, values: {}, validationState: 'Draft', currentStepIndex: 0, history: [], updatedAt: NOW, updatedBy: 'Vendor' } as ActivityEntry
        entries.push(e)
      }
      const w = resolveInstanceDates(row, model, def, part)
      if (w.status !== 'resolved') continue
      k++
      // A vendor submits a part's whole plan in one go, so every activity of these parts is planned.
      // Planned after the part's acknowledgement (latest sample ack: 5 Oct).
      const at = `2026-10-0${6 + (k % 3)}T11:00:00Z`
      // 'review': the first planned activity and every third one fall outside the window (dates shifted by 4–12 days).
      const outside = (mode === 'partial' && k % 3 === 0) || (mode === 'review' && (k === 1 || k % 3 === 0))
      const shift = mode === 'review' ? 4 + ((nth * 3 + k) % 9) : 9
      const date = outside ? addDays(w.end, shift) : w.end
      const start = outside ? addDays(w.start, shift) : w.start
      const version = { start, date, by: part.vendorName, byRole: 'Vendor' as const, at, remark: outside ? (mode === 'review' ? REMARKS[(nth + k) % REMARKS.length] : 'Tool modification at sub-supplier') : undefined }
      if (mode === 'partial' && k === 5) {
        e.vendorPlan = { current: version, history: [], status: 'Sent back', decision: { by: part.pic, at: '2026-10-10T10:00:00Z', comment: 'Align with the trial build date' } }
        e.history = [...e.history, { timestamp: at, persona: 'Vendor', actorName: part.vendorName, action: `Planned dates ${start} → ${date}` },
          { timestamp: '2026-10-10T10:00:00Z', persona: 'PIC', actorName: part.pic, action: `Sent back planned dates ${start} → ${date}`, comment: 'Align with the trial build date' }]
        continue
      }
      e.vendorPlan = outside
        ? { current: version, history: [], status: 'Submitted' }
        : { current: version, history: [], status: 'Approved', decision: { by: 'Within the planned window', at } }
      e.history = [...e.history, { timestamp: at, persona: 'Vendor', actorName: part.vendorName, action: `Planned dates ${start} → ${date}` }]
    }
  }
  planPart('31100-M74LD1', 'full')
  planPart('35520-M68P00', 'partial')
  ;['31100-M74LD0', '71811-M82P00', '84701-M55R10', '31100-M74LD2', '71811-M82P02', '35520-M68P01', '84701-M55R11', '95100-M82P11', '39100-M74F01']
    .forEach((no, n) => planPart(no, 'review', n))
  // One bundled part with its own data for an activity: a copy of its main part's entry (after the main part's vendor
  // plan is seeded, so the copy carries it), then changed for this part.
  {
    const seed = DEMO_PARTS.find((x) => x.partNo === OWN_DATA_PART)
    const src = seed?.main ? entries.find((e) => e.partNo === seed.main && e.validationState === 'Draft' && Object.keys(e.values).length > 0) ?? entries.find((e) => e.partNo === seed.main) : undefined
    if (seed && src) {
      const textKey = Object.keys(src.values).find((k) => typeof src.values[k] === 'string')
      entries.push({
        // (The main part's actions, deviations and NG rounds stay on the main part.)
        ...src, id: makeEntryId(src.templateRowId, OWN_DATA_PART), partNo: OWN_DATA_PART, bundleOwn: true, actions: undefined, deviations: undefined, ngRounds: undefined,
        values: textKey ? { ...src.values, [textKey]: `${src.values[textKey]} (${OWN_DATA_PART.slice(-3)} colour)` } : { ...src.values },
        history: [...src.history, { timestamp: '2026-10-09T10:00:00Z', persona: 'PIC', actorName: seed.pic, action: `Own data for this bundled part (copied from main part ${seed.main})` }],
      })
    }
  }
  seedPpvt(entries, parts, actById, templateRows, models)
  seedPpvt(entries, parts, actById, templateRows, models, 'sop-15d', PPVT_DEMO_SAMPLES)
  seedProcessAudit(entries, parts, actById, templateRows, models)
  seedOtopVendor(entries, parts, actById, templateRows, models)
  seedOtopShowcase(entries, parts, actById, templateRows, models)
  seedOtopShowcase(entries, parts, actById, templateRows, models, 'pp-11', INSP_SHOWCASE_LIST, inspectionShowcaseCases)
  // Other vendors' Part Inspection and OTOP cases (VENDOR_SHOWCASE), each dated from its own model's MRD.
  for (const [partNo, insp, otop] of VENDOR_SHOWCASE) {
    seedOtopShowcase(entries, parts, actById, templateRows, models, 'pp-11', [[partNo, '', '']], (...a: Parameters<typeof inspectionShowcaseCases>) => [inspectionShowcaseCases(...a)[insp]])
    if (otop >= 0) seedOtopShowcase(entries, parts, actById, templateRows, models, 'mpp-1', [[partNo, '', '']], (...a: Parameters<typeof otopShowcaseCases>) => [otopShowcaseCases(...a)[otop]])
  }
  seedStageCustom(entries, parts, actById, templateRows, models)
  seedSoraShowcase(entries, parts, actById, templateRows, models)
  seedSorConfShowcase(entries, parts, actById, templateRows)
  delayReasons.push(...seedVendorDelays(entries, parts, activities, templateRows, models, partReleases, partAcks, delayReasons))
  // An activity that reads another one (derivedRows from an activity) has nothing before that one is approved: its
  // samples on a part whose source is not approved are not started (a later step may have moved the source back).
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]
    const sources = (actById.get(e.activityId)?.fields ?? []).flatMap((f) => (f.derivedRows?.from === 'activity' ? [f.derivedRows.activityId] : []))
    if (sources.some((a) => entries.find((x) => x.activityId === a && x.partNo === e.partNo)?.validationState !== 'Approved')) entries.splice(i, 1)
  }
  // Client, Dec 16: every sample case, whatever made it, agrees with today's checks (sums, date order, nothing in the
  // future); a case changed here has its calculated values worked out again.
  for (const e of entries) {
    const def = actById.get(e.activityId)
    if (!def) continue
    const before = JSON.stringify(e.values)
    // Planned dates the vendor's approved plan gives (FieldDefinition.fromVendorPlan) hold that plan, as the form shows it.
    const plan = def.followVendorPlan ? approvedPlanDates(e.vendorPlan) : undefined
    if (plan) for (const f of def.fields) {
      const d = f.fromVendorPlan === 'start' ? plan.start : f.fromVendorPlan === 'end' ? plan.date : undefined
      if (d && f.key in e.values) e.values[f.key] = d
    }
    // … and an on-time sample stays on time against it (an actual never after its planned date when no delay is given).
    if (plan && !def.fields.some((f) => f.type === 'table' && f.minRows && Array.isArray(e.values[f.key]) && e.values[f.key].length > 0)) for (const f of def.fields) {
      if (f.type !== 'date' || !/actual/.test(f.key) || typeof e.values[f.key] !== 'string') continue
      const p = e.values[f.key.replace('actual', 'planned')]
      if (typeof p === 'string' && e.values[f.key] > p && p <= APP_TODAY) e.values[f.key] = p
    }
    settleSample(def, e.values)
    // (A form still being filled may hold a sum not finished yet.)
    if (e.validationState === 'Submitted' || e.validationState === 'Approved') settleTableSums(def, e.values)
    if (JSON.stringify(e.values) === before) continue
    const part = parts.find((p) => p.partNo === e.partNo)
    const row = templateRows.find((r) => r.id === e.templateRowId)
    if (!part || !row) continue
    const model = models.find((m) => m.name === part.model)
    const mrd = getMilestoneMrd(model, row.subType ? subTypeMrdKey(row.milestoneId, row.subType) : row.milestoneId) ?? '2026-10-24'
    e.values = evaluateCalculatedFields(def, e.values, part, mrd)
  }
  return { parts, entries, partReleases, partAcks, delayReasons, models }
}

/** One hand-written PPVT case: the form's values (calculated fields are filled in) and where it stands in the flow. */
interface PpvtSample {
  partNo: string
  values: Record<string, any>
  state: ActivityEntry['validationState']
  history: (pic: string) => HistoryLog[]
  /** Workflow step the entry is at (default: the last step when submitted / approved). */
  step?: number
}

const PPVT_NEXT = 'Next verification cycle: repeat the PPVT (steps 1 and 2) and enter the fresh results.'
const PPVT_MSIL_NG = 'MSIL PPVT check found NG: give the action plan and target date(s), then submit.'

/**
 * PPVT confirmation (sop-15) examples at every stage of the verification-cycle flow, replacing the generic sample
 * values on these parts: just started (draft), NG being written up (draft), NG waiting for the PIC's classification or
 * MSIL check, MSIL check NG (back to the vendor), Re-PPVT / countermeasure verification due (with the vendor), a new
 * cycle OK waiting for the PIC's check or approval, closed cases (OK first time, OK after a new cycle, MSIL check OK),
 * and on-time (Upcoming) cases.
 */
const PPVT_SAMPLES: PpvtSample[] = [
  {
    // Vendor scope, capacity and quality OK on the first cycle → Done, case Closed, approved.
    partNo: '31100-M74LD0',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 450, capacity_observed: 480, target_date: '2026-10-08', quality_status: 'OK' }] },
    state: 'Approved',
    history: (pic) => [
      { timestamp: '2026-10-09T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-11T10:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved' }
    ]
  },
  {
    // Vendor scope, shared line, Both NG (600 observed vs 775 required, crimp rejections) → PIC: Re-PPVT → cycle 2 OK → Closed, approved.
    partNo: '35520-M68P00',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [
        {
          volume_current: 675, volume_other: 100, capacity_observed: 600, target_date: '2026-09-25', quality_status: 'NG',
          capacity_issue: 'Single crimping machine is the bottleneck for both models.',
          capacity_action_plan: 'Install a second crimping machine and train two operators.',
          capacity_target_date: '2026-10-05',
          quality_issue: '1. Crimp height out of spec on 4 terminals.\n2. Insulation nicked on 2 wires.',
          quality_action_plan: 'Replace the crimp applicator; check crimp height every 2 hours.',
          rejection_pct: 3.5,
          quality_target_date: '2026-10-08'
        },
        { volume_current: 675, volume_other: 100, capacity_observed: 790, target_date: '2026-10-08', quality_status: 'OK' }
      ],
      reverification_cycles: [{
        requirement: 'Re-PPVT',
        current_status: 'Second crimping machine running from 3 Oct; new applicator fitted on 6 Oct.',
        capacity_cm_category: 'Additional facility installed',
        quality_concern_category: 'Process correction',
        case_status: 'Open',
        target_date_if_pending: '2026-10-08',
        capacity_impl_date: '2026-10-03',
        quality_impl_date: '2026-10-06'
      }]
    },
    state: 'Approved',
    history: (pic) => [
      { timestamp: '2026-09-26T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-09-29T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Classified cycle 1: Re-PPVT.' },
      { timestamp: '2026-09-29T11:00:01Z', persona: 'System' as any, action: 'Sent back', comment: PPVT_NEXT },
      { timestamp: '2026-10-10T10:00:00Z', persona: 'Vendor', action: 'Submitted', comment: 'Cycle 2 OK: 790 / day against 775.' },
      { timestamp: '2026-10-12T10:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved' }
    ]
  },
  {
    // MSIL scope: the vendor says OK, the PIC's own check is capacity NG (430 vs 520) → back to the vendor for the plan and target date.
    partNo: '71811-M82P00',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [{ volume_current: 520, capacity_observed: 540, target_date: '2026-10-06', quality_status: 'OK' }],
      ppvt_msil: [{ volume_current: 520, capacity_observed: 430, quality_status: 'OK', capacity_issue: 'Paint line cycle time is 20% over plan.' }]
    },
    state: 'Sent back',
    history: (pic) => [
      { timestamp: '2026-10-07T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-09T15:00:00Z', persona: 'PIC', actorName: pic, action: 'Sent back', comment: PPVT_MSIL_NG }
    ]
  },
  {
    // Vendor scope, Quality NG → PIC: Re-PPVT → cycle 2 started (with the vendor), case Open.
    partNo: '84701-M55R10',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [
        {
          volume_current: 1200, capacity_observed: 1300, target_date: '2026-10-02', quality_status: 'NG',
          quality_issue: 'Ra 0.9 µm against 0.8 µm max after grinding on 18 of 500 pins.',
          quality_action_plan: 'Dress the grinding wheel twice as often; 100% Ra check until stable.',
          rejection_pct: 3.6,
          quality_target_date: '2026-10-20'
        },
        {}
      ],
      reverification_cycles: [{
        requirement: 'Re-PPVT',
        current_status: 'Countermeasure on trial at the vendor; Ra within limit on the last 3 lots.',
        quality_concern_category: 'Process correction',
        case_status: 'Open',
        target_date_if_pending: '2026-10-20',
        quality_impl_date: '2026-10-12'
      }]
    },
    state: 'Sent back',
    history: (pic) => [
      { timestamp: '2026-10-03T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-06T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Classified cycle 1: Re-PPVT.' },
      { timestamp: '2026-10-06T11:00:01Z', persona: 'System' as any, action: 'Sent back', comment: PPVT_NEXT }
    ]
  },
  {
    // MSIL scope, the vendor's PPVT is capacity NG with a plan → waiting for the PIC's MSIL check.
    partNo: '95100-M82P10',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [{
        volume_current: 300, capacity_observed: 260, target_date: '2026-10-10', quality_status: 'OK',
        capacity_issue: 'Mould cooling time longer than planned.',
        capacity_action_plan: 'Fit conformal cooling inserts in the mould; add a second shift on the press.',
        capacity_target_date: '2026-11-05'
      }]
    },
    state: 'Submitted',
    history: () => [{ timestamp: '2026-10-11T10:00:00Z', persona: 'Vendor', action: 'Submitted' }]
  },
  {
    // Just started: the vendor has entered the volume and target date, nothing measured yet → Not Done, draft.
    partNo: '31100-M74LD1',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 450, target_date: '2026-10-28' }] },
    state: 'Draft',
    history: () => []
  },
  {
    // The vendor is writing up a quality NG (no plan or target date yet), not submitted → draft, case Open.
    partNo: '84701-M55R11',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [{
        volume_current: 900, capacity_observed: 950, target_date: '2026-10-12', quality_status: 'NG',
        quality_issue: 'Thread damage on 12 bolts: thread rolling die worn.',
        rejection_pct: 1.3
      }]
    },
    state: 'Draft',
    history: () => []
  },
  {
    // Vendor scope, capacity NG twice → PIC: Re-PPVT, then Countermeasure Verification → cycle 3 started; with the vendor.
    partNo: '31100-M74LD2',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [
        {
          volume_current: 400, capacity_observed: 310, target_date: '2026-09-15', quality_status: 'OK',
          capacity_issue: 'One aiming station for the whole line.',
          capacity_action_plan: 'Run the aiming station on a second shift.',
          capacity_target_date: '2026-09-28'
        },
        {
          volume_current: 400, capacity_observed: 370, target_date: '2026-09-28', quality_status: 'OK',
          capacity_issue: 'Second shift short of trained operators.',
          capacity_action_plan: 'Add a second aiming station; train 3 more operators.',
          capacity_target_date: '2026-10-25'
        },
        {}
      ],
      reverification_cycles: [
        { requirement: 'Re-PPVT', current_status: 'Second shift started on 22 Sep.', capacity_cm_category: 'Additional working hours (not three shifts)', case_status: 'Open', target_date_if_pending: '2026-09-28', capacity_impl_date: '2026-09-22' },
        { requirement: 'Countermeasure Verification', current_status: 'Second aiming station ordered; delivery 18 Oct.', capacity_cm_category: 'Additional facility installed', case_status: 'Open', target_date_if_pending: '2026-10-25' }
      ]
    },
    state: 'Sent back',
    history: (pic) => [
      { timestamp: '2026-09-16T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-09-18T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Classified cycle 1: Re-PPVT.' },
      { timestamp: '2026-09-18T11:00:01Z', persona: 'System' as any, action: 'Sent back', comment: PPVT_NEXT },
      { timestamp: '2026-09-29T10:00:00Z', persona: 'Vendor', action: 'Submitted', comment: 'Cycle 2: 370 / day, still capacity NG.' },
      { timestamp: '2026-10-01T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Classified cycle 2: Countermeasure Verification.' },
      { timestamp: '2026-10-01T11:00:01Z', persona: 'System' as any, action: 'Sent back', comment: PPVT_NEXT }
    ]
  },
  {
    // MSIL scope: the vendor says quality NG, the PIC's own check is OK → the PIC's result is final: Closed, to approve.
    partNo: '71811-M82P02',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [{
        volume_current: 350, capacity_observed: 380, target_date: '2026-10-05', quality_status: 'NG',
        quality_issue: 'Gloss below the limit sample on the lower edge of 6 claddings.',
        quality_action_plan: 'Raise mould temperature by 5 °C; check gloss each hour.',
        rejection_pct: 1.7,
        quality_target_date: '2026-10-18'
      }],
      ppvt_msil: [{ volume_current: 350, capacity_observed: 380, quality_status: 'OK' }]
    },
    state: 'Submitted',
    history: (pic) => [
      { timestamp: '2026-10-06T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-08T14:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'MSIL PPVT check: OK at 380 / day; gloss within the limit sample.' }
    ]
  },
  {
    // Vendor scope, capacity NG → PIC: Countermeasure Verification → cycle 2 OK, submitted: Closed, waiting for the PIC to approve.
    partNo: '35520-M68P01',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [
        {
          volume_current: 500, capacity_observed: 440, target_date: '2026-09-30', quality_status: 'OK',
          capacity_issue: 'Manual taping on the main branch.',
          capacity_action_plan: 'Bring in a semi-automatic taping machine.',
          capacity_target_date: '2026-10-12'
        },
        { volume_current: 500, capacity_observed: 520, target_date: '2026-10-12', quality_status: 'OK' }
      ],
      reverification_cycles: [{
        requirement: 'Countermeasure Verification',
        current_status: 'Taping machine installed on 9 Oct.',
        capacity_cm_category: 'Additional facility installed',
        case_status: 'Open',
        target_date_if_pending: '2026-10-12',
        capacity_impl_date: '2026-10-09'
      }]
    },
    state: 'Submitted',
    history: (pic) => [
      { timestamp: '2026-10-01T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-02T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Classified cycle 1: Countermeasure Verification.' },
      { timestamp: '2026-10-02T11:00:01Z', persona: 'System' as any, action: 'Sent back', comment: PPVT_NEXT },
      { timestamp: '2026-10-13T10:00:00Z', persona: 'Vendor', action: 'Submitted', comment: 'Cycle 2 OK: 520 / day against 500.' }
    ]
  },
  {
    // MSIL scope, cycle 1 quality NG by both → Re-PPVT → cycle 2: the vendor says OK, the PIC's check of it is still to do; Open.
    partNo: '95100-M82P11',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [
        {
          volume_current: 280, capacity_observed: 300, target_date: '2026-09-26', quality_status: 'NG',
          quality_issue: 'Short shot at the clip mounting boss.',
          quality_action_plan: 'Add a vent at the boss; raise injection pressure.',
          rejection_pct: 4.2,
          quality_target_date: '2026-10-09'
        },
        { volume_current: 280, capacity_observed: 300, target_date: '2026-10-09', quality_status: 'OK' }
      ],
      ppvt_msil: [
        { volume_current: 280, capacity_observed: 300, quality_status: 'NG', quality_issue: 'Short shot confirmed on 11 of 280.', rejection_pct: 3.9 },
        {}
      ],
      reverification_cycles: [{
        requirement: 'Re-PPVT',
        current_status: 'Vent added to the mould on 5 Oct.',
        quality_concern_category: 'Part correction',
        case_status: 'Open',
        target_date_if_pending: '2026-10-09',
        quality_impl_date: '2026-10-05'
      }]
    },
    state: 'Submitted',
    history: (pic) => [
      { timestamp: '2026-09-27T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-09-29T15:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'MSIL check NG; classified cycle 1: Re-PPVT.' },
      { timestamp: '2026-09-29T15:00:01Z', persona: 'System' as any, action: 'Sent back', comment: PPVT_NEXT },
      { timestamp: '2026-10-10T10:00:00Z', persona: 'Vendor', action: 'Submitted', comment: 'Cycle 2 OK.' }
    ]
  },
  {
    // MSIL scope, OK by the vendor and by the PIC's check → Closed, approved.
    partNo: '39100-M74F01',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [{ volume_current: 600, capacity_observed: 650, target_date: '2026-10-03', quality_status: 'OK' }],
      ppvt_msil: [{ volume_current: 600, capacity_observed: 640, quality_status: 'OK' }]
    },
    state: 'Approved',
    history: (pic) => [
      { timestamp: '2026-10-04T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-07T12:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved', comment: 'MSIL PPVT check OK at 640 / day.' }
    ]
  },
  // ── Upcoming: on time and still to do (draft with the vendor, or submitted and waiting for the PIC) ──
  {
    // Draft: the vendor has planned the PPVT (volume and target date), nothing measured yet.
    partNo: '38500-M74K00',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 800, target_date: '2026-11-20' }] },
    state: 'Draft',
    history: () => []
  },
  {
    // Draft: MSIL scope; the vendor has planned the PPVT, nothing measured yet.
    partNo: '72330-M82P50',
    values: { msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 420, target_date: '2026-11-25' }] },
    state: 'Draft',
    history: () => []
  },
  {
    // Draft: shared line (450 + 50), capacity 520 and quality OK; the vendor has not submitted it yet.
    partNo: '35910-M74K10',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 450, volume_other: 50, capacity_observed: 520, target_date: '2026-10-14', quality_status: 'OK' }] },
    state: 'Draft',
    history: () => []
  },
  {
    // Draft: capacity NG (1180 vs 1500); the vendor is writing up the issue (no plan or target date yet).
    partNo: '12611-M55R40',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [{
        volume_current: 1500, capacity_observed: 1180, target_date: '2026-10-13', quality_status: 'OK',
        capacity_issue: 'Two-cavity mould; cycle time 38 s against 30 s planned.'
      }]
    },
    state: 'Draft',
    history: () => []
  },
  {
    // Submitted: Vendor scope, OK → Closed; waiting for the PIC to approve.
    partNo: '17400-M55R30',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 950, capacity_observed: 1000, target_date: '2026-10-10', quality_status: 'OK' }] },
    state: 'Submitted',
    history: () => [{ timestamp: '2026-10-11T10:00:00Z', persona: 'Vendor', action: 'Submitted' }]
  },
  {
    // Submitted: Vendor scope, shared line (2400 + 600), OK → Closed; waiting for the PIC to approve.
    partNo: '75111-M68P50',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 2400, volume_other: 600, capacity_observed: 3100, target_date: '2026-10-09', quality_status: 'OK' }] },
    state: 'Submitted',
    history: () => [{ timestamp: '2026-10-13T10:00:00Z', persona: 'Vendor', action: 'Submitted' }]
  },
  {
    // Submitted: MSIL scope, the vendor says OK; the PIC's own check is still to do (case Open).
    partNo: '82810-M82P30',
    values: { msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 640, capacity_observed: 700, target_date: '2026-10-12', quality_status: 'OK' }] },
    state: 'Submitted',
    history: () => [{ timestamp: '2026-10-13T10:00:00Z', persona: 'Vendor', action: 'Submitted' }]
  },
  {
    // Submitted: MSIL scope, the vendor's PPVT is quality NG with a plan; waiting for the PIC's check (case Open).
    partNo: '74820-M82P60',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [{
        volume_current: 380, capacity_observed: 400, target_date: '2026-10-08', quality_status: 'NG',
        quality_issue: 'Hinge pin flash makes the lid stick on 9 of 380.',
        quality_action_plan: 'Re-cut the parting line at the hinge; add a flash check at the press.',
        rejection_pct: 2.4,
        quality_target_date: '2026-11-10'
      }]
    },
    state: 'Submitted',
    history: () => [{ timestamp: '2026-10-09T10:00:00Z', persona: 'Vendor', action: 'Submitted' }]
  },
  {
    // Submitted: MSIL scope, the vendor and the PIC's check both OK → Closed; waiting for the PIC to approve.
    partNo: '74410-M82P40',
    values: {
      msil_scope: 'MSIL scope',
      ppvt_self: [{ volume_current: 520, capacity_observed: 560, target_date: '2026-10-07', quality_status: 'OK' }],
      ppvt_msil: [{ volume_current: 520, capacity_observed: 540, quality_status: 'OK' }]
    },
    state: 'Submitted',
    history: (pic) => [
      { timestamp: '2026-10-08T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-12T14:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'MSIL PPVT check: OK at 540 / day.' }
    ]
  },
  {
    // Submitted: Vendor scope, quality NG → PIC: OK As It Is → the case ends (Closed); waiting for the PIC to approve.
    partNo: '36620-M68P40',
    values: {
      msil_scope: 'Vendor scope',
      ppvt_self: [{
        volume_current: 700, capacity_observed: 760, target_date: '2026-09-28', quality_status: 'NG',
        quality_issue: 'Cosmetic tape wrinkles on 3 harnesses (no functional effect).',
        quality_action_plan: 'Re-train the taping operators; tension check at the start of each shift.',
        rejection_pct: 0.4,
        quality_target_date: '2026-10-10'
      }],
      reverification_cycles: [{
        requirement: 'OK As It Is',
        current_status: 'Cosmetic only; accepted by MSIL QA.',
        quality_concern_category: 'Process correction',
        case_status: 'Closed'
      }]
    },
    state: 'Submitted',
    history: (pic) => [
      { timestamp: '2026-09-29T10:00:00Z', persona: 'Vendor', action: 'Submitted' },
      { timestamp: '2026-10-01T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Classified cycle 1: OK As It Is — case closed.' }
    ]
  }
]

/** PPVT Confirmation (sop-15d, the client's Builder setup): one case per step of its verification-cycle flow. */
type Meas = { cur: number; other?: number; obs: number; date: string; quality: 'OK' | 'NG' }
/** One PPVT row: the measurements, and the NG details the row's statuses ask for (capacity NG = observed < total). */
const ppvtRow = (m: Meas, ng: { capIssue?: string; capCm?: string; capPlan?: string; capDate?: string; qIssue?: string; qCm?: string; qPlan?: string; rej?: number; qDate?: string } = {}) => ({
  current_volume: m.cur, ...(m.other ? { other_volume: m.other } : {}), capacity_observed: m.obs, ppvt_actual_date: m.date, quality_status: m.quality,
  // MSIL has accepted each plan (client, Dec 9: the PIC decides the plan and date, choosing the requirement with it).
  ...(m.obs < m.cur + (m.other ?? 0) ? { capacity_issue: ng.capIssue, capacity_cm_category: ng.capCm, capacity_action_plan: ng.capPlan, capacity_target_date: ng.capDate, capacity_first_target: ng.capDate, capacity_plan_decision: 'Accept' } : {}),
  ...(m.quality === 'NG' ? { quality_issue: ng.qIssue, quality_cm_category: ng.qCm, quality_action_plan: ng.qPlan, rejection_pct: ng.rej, quality_target_date: ng.qDate, quality_first_target: ng.qDate, quality_plan_decision: 'Accept' } : {})
})
const CAP = { capIssue: 'Line short of the daily volume on the bottleneck station.', capCm: '2.Additional Working Hours but not three shift', capPlan: 'Second shift on the bottleneck station.', capDate: '2026-11-10' }
const QUAL = { qIssue: 'Dimensional variation on 6 of 200 parts.', qCm: 'Process Correction', qPlan: 'Fixture re-set; hourly check for 3 lots.', rej: 3, qDate: '2026-11-12' }
/** The vendor's closure of an action: closed on a date, or still open with the reason for delay. */
const CAP_DONE = (on: string, why?: string) => ({ capacity_action_status: 'Closed', capacity_closure_remarks: 'Second shift running; daily volume met for a week.', capacity_closed_on: on, ...(why ? { capacity_delay_remark: 'Second shift operator training took a week longer.' } : {}) })
const QUAL_DONE = (on: string, why?: string) => ({ quality_action_status: 'Closed', quality_closure_remarks: 'Countermeasure in place and verified on the line.', quality_closed_on: on, ...(why ? { quality_delay_remark: 'Fixture spares came late from the tool room.' } : {}) })
/** The PIC's MSIL PPVT measurements (total volume, capacity observed, date, quality). */
const msilRow = (cur: number, obs: number, date: string, quality: string) => ({ current_volume: cur, capacity_observed: obs, ppvt_actual_date: date, quality_status: quality })
const SENT_NEXT = 'Next verification cycle: repeat the PPVT and enter the fresh results.'
const PPVT_DEMO_SAMPLES: PpvtSample[] = [
  // Just started: the vendor has entered the volumes, nothing measured yet.
  { partNo: '38500-M74K00', values: { vendor_ppvt: [{ current_volume: 800, other_volume: 150 }] }, state: 'Draft', history: () => [] },
  // Vendor PPVT OK and submitted; the PIC has marked MSIL scope, the MSIL PPVT is still to do.
  { partNo: '17400-M55R30', values: { scope: 'MSIL scope', vendor_ppvt: [ppvtRow({ cur: 950, obs: 1000, date: '2026-10-10', quality: 'OK' })] }, state: 'Submitted', step: 1,
    history: () => [{ timestamp: '2026-10-11T10:00:00Z', persona: 'Vendor', action: 'Submitted' }] },
  // Vendor scope, Vendor PPVT Both NG (600 vs 775; quality NG): the PIC's requirement is asked (no MSIL PPVT). The
  // Vendor scope, Vendor PPVT Both NG (600 vs 775; quality NG), plans and target dates sent: the PIC accepts or sends
  // back each plan, choosing the round's requirement with the acceptance (client, Dec 9).
  { partNo: '31100-M74LD0', values: { scope: 'Vendor scope',
    vendor_ppvt: [{ ...ppvtRow({ cur: 675, other: 100, obs: 600, date: '2026-10-08', quality: 'NG' }, { ...CAP, ...QUAL, capDate: '2026-12-20', qDate: '2026-12-22' }), capacity_plan_decision: undefined, quality_plan_decision: undefined }],
  }, state: 'Submitted', step: 1,
    history: () => [{ timestamp: '2026-10-09T10:00:00Z', persona: 'Vendor', action: 'Submitted' }] },
  // MSIL scope, the vendor declares capacity NG (no MSIL PPVT that round, client Dec 9) → PIC: Re-PPVT → a new round;
  // back with the vendor (MSIL checks round 2 once the vendor declares it OK).
  { partNo: '35520-M68P00', values: { scope: 'MSIL scope',
    vendor_ppvt: [{ ...ppvtRow({ cur: 500, obs: 440, date: '2026-10-01', quality: 'OK' }, CAP), ...CAP_DONE('2026-11-08') }, {}],
    msil_ppvt: [{}, {}],
    msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }, state: 'Sent back',
    history: (pic) => [{ timestamp: '2026-10-02T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-05T11:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Requirement: Re-PPVT.' }, { timestamp: '2026-10-05T11:00:01Z', persona: 'System' as any, action: 'Sent back', comment: SENT_NEXT }] },
  // Vendor quality NG (no MSIL PPVT) → PIC: Counter Measure Verification → the vendor's round 2 OK → the PIC closed it
  // with comments and its closure date (no SIC).
  { partNo: '39100-M74F01', values: { scope: 'MSIL scope',
    vendor_ppvt: [{ ...ppvtRow({ cur: 600, obs: 650, date: '2026-09-26', quality: 'NG' }, QUAL), ...QUAL_DONE('2026-10-02') }, ppvtRow({ cur: 600, obs: 660, date: '2026-10-09', quality: 'OK' })],
    msil_ppvt: [{}],
    msil_requirement: [{ requirement: 'Counter Measure Verification', quality_cm_actual_date: '2026-10-02' }, {}],
    closure_comments: 'Countermeasure verified; capacity and quality OK.', closure_date: '2026-10-11' }, state: 'Approved', step: 1,
    history: (pic) => [{ timestamp: '2026-09-27T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-10T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-11T10:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved', comment: 'All PPVTs OK.' }] },
  // Vendor PPVT OK, MSIL PPVT capacity NG: back to the vendor for the capacity action plan and target date; the
  // PIC's requirement follows once they are in.
  { partNo: '82810-M82P30', values: { scope: 'MSIL scope', vendor_ppvt: [ppvtRow({ cur: 640, obs: 700, date: '2026-10-12', quality: 'OK' })], msil_ppvt: [msilRow(640, 580, '2026-10-13', 'OK')], msil_requirement: [{}] }, state: 'Sent back',
    history: (pic) => [{ timestamp: '2026-10-12T15:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-13T16:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'MSIL PPVT: capacity NG (580 vs 640 / day).' }, { timestamp: '2026-10-13T16:00:01Z', persona: 'System' as any, action: 'Sent back', comment: 'Action needed: give the action plan and target date for the NG found in the MSIL PPVT, or the reason for delay of an action not closed by its target date.' }] },
  // Vendor capacity NG (no MSIL PPVT) → PIC: Counter Measure Verification → only the vendor's PPVT repeats.
  { partNo: '71811-M82P00', values: { scope: 'MSIL scope',
    vendor_ppvt: [{ ...ppvtRow({ cur: 520, obs: 430, date: '2026-10-06', quality: 'OK' }, CAP), ...CAP_DONE('2026-11-06') }, {}],
    msil_ppvt: [{}],
    msil_requirement: [{ requirement: 'Counter Measure Verification' }, {}] }, state: 'Sent back',
    history: (pic) => [{ timestamp: '2026-10-07T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-09T15:00:00Z', persona: 'PIC', actorName: pic, action: 'Saved', comment: 'Requirement: Counter Measure Verification.' }, { timestamp: '2026-10-09T15:00:01Z', persona: 'System' as any, action: 'Sent back', comment: SENT_NEXT }] },
  // Client, Dec 18: first time OK — MSIL scope, the vendor's and MSIL's PPVT both OK; closed by the PIC.
  { partNo: '72330-M82P50', values: { scope: 'MSIL scope', vendor_ppvt: [ppvtRow({ cur: 600, obs: 680, date: '2026-10-03', quality: 'OK' })], msil_ppvt: [msilRow(600, 660, '2026-10-06', 'OK')],
    closure_comments: 'Vendor and MSIL PPVT OK: capacity and quality met.', closure_date: '2026-10-08' }, state: 'Approved', step: 1,
    history: (pic) => [{ timestamp: '2026-10-04T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-08T10:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved', comment: 'PPVT OK.' }] },
  // … and Vendor scope: the vendor's PPVT OK; closed by the PIC.
  { partNo: '12611-M55R40', values: { scope: 'Vendor scope', vendor_ppvt: [ppvtRow({ cur: 900, obs: 980, date: '2026-10-02', quality: 'OK' })],
    closure_comments: 'Vendor PPVT OK: capacity and quality met.', closure_date: '2026-10-05' }, state: 'Approved', step: 1,
    history: (pic) => [{ timestamp: '2026-10-03T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-10-05T10:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved', comment: 'PPVT OK.' }] },
  // MSIL scope, the vendor declares quality NG (no MSIL PPVT) → PIC: OK As It Is → closed by the PIC with comments; now
  // with the SIC for approval.
  { partNo: '84701-M55R10', values: { scope: 'MSIL scope',
    vendor_ppvt: [{ ...ppvtRow({ cur: 1200, obs: 1300, date: '2026-10-02', quality: 'NG' }, QUAL), ...QUAL_DONE('2026-11-18', 'Others') }],
    msil_ppvt: [{}],
    msil_requirement: [{ requirement: 'OK As It Is' }],
    closure_comments: 'Accepted as it is: 3% rejection within limit; SIC to approve.', closure_date: '2026-11-20' }, state: 'Submitted', step: 2,
    history: (pic) => [{ timestamp: '2026-10-04T10:00:00Z', persona: 'Vendor', action: 'Submitted' }, { timestamp: '2026-11-20T10:00:00Z', persona: 'PIC', actorName: pic, action: 'Approved', comment: 'OK As It Is.' }] }
]

/** Writes the PPVT examples onto their parts' sop-15 entry (made if missing); the vendor's planned dates are kept. */
function seedPpvt(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[], models: ModelRecord[], activityId = 'sop-15', samples: PpvtSample[] = PPVT_SAMPLES) {
  const def = actById.get(activityId)
  if (!def) return
  const lastStep = Math.max(0, def.flow.steps.length - 1)
  for (const s of samples) {
    const part = parts.find((p) => p.partNo === s.partNo)
    const row = part && templateRows.find((r) => r.activityId === activityId && r.section === part.section)
    if (!part || !row) continue
    const model = models.find((m) => m.name === part.model)
    const mrd = getMilestoneMrd(model, row.subType ? subTypeMrdKey(row.milestoneId, row.subType) : row.milestoneId) ?? '2026-12-15'
    let values = evaluateCalculatedFields(def, structuredClone(s.values), part, mrd)
    // As a save does: start the rows the values call for (e.g. the classification row of an NG cycle).
    const extra = { ...ruleExtra(def, undefined, { part }), mrd }
    const start = rowsToStart(def, values, extra)
    if (start.length) {
      for (const f of start) values[f.key] = [...(Array.isArray(values[f.key]) ? values[f.key] : []), newRowFor(f, 'System', values)]
      values = evaluateCalculatedFields(def, values, part, mrd)
    }
    for (let pass = 0; pass < 4; pass++) {
      const cond = evaluateConditionalRules(def.fields, values)
      // Only entered values a rule hides (calculated and "not on the form" fields stay: other rules read them).
      const hidden = def.fields.filter((f) => cond[f.key] && !cond[f.key].visible && f.key in values && !f.hiddenFromForm && f.source !== 'calculated')
      if (hidden.length === 0) break
      for (const f of hidden) delete values[f.key]
    }
    // Submitted once: the vendor's filled cells stay as submitted (FieldDefinition.lockSubmittedCells).
    if (s.state !== 'Draft') values = stampSubmittedCells(def, values, 'Vendor')
    const id = makeEntryId(row.id, part.partNo)
    const old = entries.find((e) => e.id === id)
    // Keep only the vendor-planning lines of the generic sample's history.
    const planLines = (old?.history ?? []).filter((h) => /planned dates/i.test(h.action))
    const history = [...planLines, ...s.history(part.pic)].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    const entry: ActivityEntry = {
      ...(old ?? {}),
      id,
      templateRowId: row.id,
      activityId,
      partNo: part.partNo,
      values,
      validationState: s.state,
      history,
      currentStepIndex: s.step ?? (s.state === 'Approved' || s.state === 'Submitted' ? lastStep : 0),
      updatedAt: NOW,
      updatedBy: s.state === 'Submitted' || s.state === 'Draft' ? 'Vendor' : 'PIC'
    }
    if (old) entries[entries.indexOf(old)] = entry
    else entries.push(entry)
  }
  // Other parts keep no generic PPVT values (they would not follow the flow): not started yet.
  const worked = new Set(samples.map((s) => s.partNo))
  for (let k = entries.length - 1; k >= 0; k--) {
    const e = entries[k]
    if (e.activityId === activityId && !worked.has(e.partNo) && !e.vendorPlan) entries.splice(k, 1)
    else if (e.activityId === activityId && !worked.has(e.partNo)) entries[k] = { ...e, values: {}, validationState: 'Draft', currentStepIndex: 0, history: e.history.filter((h) => /planned dates/i.test(h.action)), updatedBy: 'Vendor' }
  }
}

const SAMPLE_TODAY = '2026-10-15'

/**
 * Create 10 late activities that wait on the vendor for a delay reason. Picks activities whose planned end has
 * passed, on acknowledged parts, where the vendor enters first. Their entry goes back to Draft (or is dropped), so
 * the vendor owes a reason. Two of them already had a reason sent back by the PIC. Spread across parts.
 */
function seedVendorDelays(
  entries: ActivityEntry[],
  parts: PartRecord[],
  activities: ActivityDefinition[],
  templateRows: TemplateRow[],
  models: ModelRecord[],
  releases: PartRelease[],
  acks: PartAck[],
  existing: DelayReason[]
): DelayReason[] {
  const taken = new Set(existing.map((r) => r.entryId))
  const acked = new Set(acks.filter((a) => a.status === 'Acknowledged').map((a) => a.partNo))
  const released = new Set(releases.filter((r) => r.released).map((r) => r.partNo))
  const insts = getFilteredData(
    entries, activities, parts, templateRows, models,
    { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }, 'overview', SAMPLE_TODAY
  ).filter((i) => {
    const a = i.activity
    return (
      acked.has(i.part.partNo) && released.has(i.part.partNo) && !i.notApplicable && !followsMainPart(i) &&
      i.dates.status === 'resolved' && i.dates.end < SAMPLE_TODAY &&
      a.flow.steps[0]?.role === 'Vendor' && a.fields.some((f) => f.enteredBy === 'Vendor' && f.source !== 'calculated') &&
      !taken.has(makeEntryId(i.row.id, i.part.partNo)) &&
      // The OTOP examples stay with the vendor at their own step (seedOtopVendor).
      !(i.activity.id === 'mpp-1' && OTOP_PART_LIST.some(([no]) => no === i.part.partNo)) &&
      // SOR Adherence has only its own examples (seedSoraShowcase): no empty "submitted" forms for it.
      i.activity.id !== 'mpp-12' &&
      // The SOR showcase parts keep the step they were put at (seedSoraShowcase, seedSorConfShowcase).
      !SOR_CONF_SHOWCASE.some((c) => c.partNo === i.part.partNo) && !SORA_SHOWCASE.some((c) => c.partNo === i.part.partNo) &&
      // The stage parts keep their step (with the vendor where they were put there).
      !STAGE_INDEX.has(i.part.partNo)
    )
  })
  // Only the 10 chosen below should wait on the vendor. Any other late item the vendor holds is shown as already submitted.
  // Client, Dec 16: a form shown as submitted has what a submit asks for (no empty or half-filled "submitted" forms).
  const mrdOf = (i: (typeof insts)[number]) => getMilestoneMrd(models.find((m) => m.name === i.part.model), i.row.subType ? subTypeMrdKey(i.row.milestoneId, i.row.subType) : i.row.milestoneId) ?? '2026-10-24'
  const fullValues = (i: (typeof insts)[number], n: number) => genericValues(i.activity, i.part, mrdOf(i), n, 1, entries)
  let nth = 0
  const settle = (i: (typeof insts)[number]) => {
    const id = makeEntryId(i.row.id, i.part.partNo)
    const e = entries.find((x) => x.id === id)
    if (e) {
      if (e.validationState === 'Draft' || e.validationState === 'Sent back') {
        // The draft's own values over a full sample, with the calculated values worked out again from the merged form.
        e.values = reviewFields(i.activity).length ? fullValues(i, nth++) : evaluateCalculatedFields(i.activity, { ...fullValues(i, nth++), ...e.values }, i.part, mrdOf(i))
        e.validationState = 'Submitted'
        e.currentStepIndex = 1
        e.history = [{ timestamp: '2026-10-13T10:00:00Z', persona: 'Vendor', action: 'Submitted' }]
      }
    } else {
      entries.push({
        id, templateRowId: i.row.id, activityId: i.activity.id, partNo: i.part.partNo, values: fullValues(i, nth++), validationState: 'Submitted',
        history: [{ timestamp: '2026-10-13T10:00:00Z', persona: 'Vendor', action: 'Submitted' }], currentStepIndex: 1,
        updatedAt: NOW, updatedBy: 'Vendor'
      })
    }
  }
  // Round-robin across parts so the delays are not all on one part.
  const byPart = new Map<string, typeof insts>()
  // The vendor persona is Minda Industries, so the delays to respond to are on Minda's parts.
  for (const i of insts.filter((x) => x.part.vendorName === 'Minda Industries')) byPart.set(i.part.partNo, [...(byPart.get(i.part.partNo) ?? []), i])
  const picked: typeof insts = []
  for (let round = 0; picked.length < 10; round++) {
    let added = false
    for (const list of byPart.values()) {
      if (list[round] && picked.length < 10) { picked.push(list[round]); added = true }
    }
    if (!added) break
  }
  for (const i of insts) if (!picked.includes(i)) settle(i)
  const out: DelayReason[] = []
  picked.forEach((i, n) => {
    const id = makeEntryId(i.row.id, i.part.partNo)
    const e = entries.find((x) => x.id === id)
    if (e) {
      // With the vendor again: points under review go back to the vendor's own (client, Dec 16).
      if (reviewFields(i.activity).length && i.activity.id === 'pp-3') {
        const model = models.find((m) => m.name === i.part.model)
        e.values = genericValues(i.activity, i.part, getMilestoneMrd(model, i.row.milestoneId) ?? '2026-10-24', n, n % 3 === 2 ? 2 : 3, entries)
      }
      e.validationState = n % 3 === 2 ? 'Sent back' : 'Draft'
      e.currentStepIndex = 0
      e.history = e.validationState === 'Sent back'
        ? [{ timestamp: '2026-10-10T10:00:00Z', persona: 'PIC', actorName: i.part.pic, action: 'Sent back', comment: 'Incomplete, please redo.' }]
        : []
    }
    // Two reasons the PIC already sent back: the vendor must give a new one.
    if (n === 4 || n === 7) {
      out.push({
        id: `delay-sample-sb-${n}`, entryId: id, rowId: i.row.id, partNo: i.part.partNo, activityId: i.activity.id,
        category: 'Others', remark: 'Will complete soon.', revisedDate: undefined, by: i.part.vendorName, byRole: 'Vendor',
        at: '2026-10-12T08:00:00Z', plannedEnd: i.dates.status === 'resolved' ? i.dates.end : SAMPLE_TODAY, status: 'SentBack',
        decidedBy: i.part.pic, decidedAt: '2026-10-13T09:00:00Z', decisionComment: 'Give a firm revised date and the root cause.'
      })
    }
  })
  return out
}

const DEV_FLOW = ['PIC', 'SIC', 'DPM'] as const

/**
 * Attach a varied set of deviations, actions and NG rounds to a handful of existing entries, and build a few
 * delay-reason records, so all four Exception Management tabs (and the "needs your attention" list) show content
 * for the PIC, SIC and Vendor personas. Only touches entries that were actually created above.
 */
function seedExceptions(entries: ActivityEntry[], parts: PartRecord[]): DelayReason[] {
  const vendorByPart = new Map(parts.map((p) => [p.partNo, p.vendorName]))
  const picByPart = new Map(parts.map((p) => [p.partNo, p.pic]))
  /** First entry for a part whose activity id matches, else any entry for the part. */
  const find = (partNo: string, activityId?: string): ActivityEntry | undefined =>
    (activityId ? entries.find((e) => e.partNo === partNo && e.activityId === activityId) : undefined) ??
    entries.find((e) => e.partNo === partNo)

  // ── Deviations (PIC → SIC → DPM) in a mix of stages ──
  const dev = (
    e: ActivityEntry | undefined,
    seq: number,
    title: string,
    currentStep: number,
    status: Deviation['status'],
    targetDate: string,
    description: string,
    edocNumber: string
  ) => {
    if (!e) return
    const pic = picByPart.get(e.partNo) ?? 'Rahul Verma'
    const history: Deviation['history'] = [
      { at: '2026-10-09T09:30:00Z', by: pic, byRole: 'PIC', action: 'Raised', comment: description }
    ]
    if (status === 'Approved') {
      history.push({ at: '2026-10-10T11:00:00Z', by: pic, byRole: 'PIC', action: 'Approved at PIC' })
      history.push({ at: '2026-10-11T12:00:00Z', by: 'SIC', byRole: 'SIC', action: 'Approved at SIC' })
      history.push({ at: '2026-10-12T14:00:00Z', by: 'DPM', byRole: 'DPM', action: 'Approved at DPM' })
    } else if (status === 'Rejected') {
      history.push({ at: '2026-10-10T11:00:00Z', by: pic, byRole: 'PIC', action: 'Approved at PIC' })
      history.push({ at: '2026-10-12T14:00:00Z', by: 'SIC', byRole: 'SIC', action: 'Rejected at SIC', comment: 'Not acceptable for production: correct the part.' })
    } else if (status === 'Sent back') {
      history.push({ at: '2026-10-10T11:00:00Z', by: 'SIC', byRole: 'SIC', action: 'Sent back', comment: 'Attach the measurement report before resubmitting.' })
    } else if (currentStep >= 1) {
      history.push({ at: '2026-10-10T11:00:00Z', by: pic, byRole: 'PIC', action: 'Approved at PIC' })
    }
    const d: Deviation = {
      id: `dev-sample-${seq}`,
      title,
      description,
      edocNumber,
      targetDate,
      flow: [...DEV_FLOW],
      currentStep,
      status,
      raisedBy: pic,
      raisedByRole: 'PIC',
      raisedAt: '2026-10-09T09:30:00Z',
      decidedAt: status === 'Approved' || status === 'Rejected' ? '2026-10-12T14:00:00Z' : undefined,
      history
    }
    e.deviations = [...(e.deviations ?? []), d]
  }

  // In progress, awaiting SIC (step 1) — shows in SIC's "needs attention".
  dev(find('31100-M74LD0', 'pp-2'), 1, 'Dimensional deviation on mounting boss', 1, 'In progress', '2026-10-28', 'Boss height 0.4 mm above drawing; requesting temporary acceptance for PP lot.', 'EDOC-2026-0411')
  // In progress, awaiting PIC (step 0) — shows in PIC's "needs attention".
  dev(find('71811-M82P00', 'pp-3'), 2, 'Material grade substitution', 0, 'In progress', '2026-11-02', 'Vendor proposes equivalent PP-TD20 in place of specified grade pending approval.', 'EDOC-2026-0417')
  // Sent back — back at PIC (step 0).
  dev(find('35520-M68P00', 'pp-4'), 3, 'Connector keying mismatch', 0, 'Sent back', '2026-10-30', 'Keying orientation differs from master sample; deviation raised for SOP build.', 'EDOC-2026-0421')
  // Approved — closed, shows in the register.
  dev(find('84701-M55R10', 'pp-5'), 4, 'Surface finish Ra out of band', 2, 'Approved', '2026-10-20', 'Pin surface Ra 0.9 vs 0.8 max; accepted with monitoring.', 'EDOC-2026-0402')
  // Client, Dec 18: the other vendors' deviations, one at each stage of the chain (PIC → SIC → DPM, sent back, rejected).
  // Only on a form the part has for that activity (no stray deviation on another activity).
  const has = (partNo: string, activityId: string) => entries.find((e) => e.partNo === partNo && e.activityId === activityId)
  dev(has(otherPart(0, 4), 'pp-1'), 5, 'Casting porosity on boss face', 2, 'Approved', '2026-10-24', 'Porosity 0.3 mm on a non-sealing face; accepted for PP with 100% visual check.', 'EDOC-2026-0431')
  dev(has(otherPart(1, 4), 'pp-2'), 6, 'Thread pitch out of tolerance', 0, 'In progress', '2026-11-05', 'M8 thread pitch gauge NG on 3 of 50; temporary acceptance requested.', 'EDOC-2026-0436')
  dev(has(otherPart(1, 5), 'pp-1'), 7, 'Zinc coating thickness below spec', 1, 'In progress', '2026-11-08', 'Coating 6 µm vs 8 µm minimum; salt-spray retest planned.', 'EDOC-2026-0438')
  dev(has(otherPart(1, 4), 'pp-4'), 8, 'Unapproved sub-supplier for wire', 2, 'Rejected', '2026-10-30', 'Wire from a sub-supplier not on the approved list.', 'EDOC-2026-0440')
  dev(has(otherPart(2, 4), 'pp-3'), 9, 'Shrinkage beyond drawing limit', 0, 'Sent back', '2026-11-12', 'Shrinkage 1.8% vs 1.5%; tool correction proposed.', 'EDOC-2026-0442')
  dev(has(otherPart(3, 4), 'pp-6'), 10, 'Spring load band widened', 1, 'In progress', '2026-11-15', 'Load 52–58 N vs 54–58 N; function test passed.', 'EDOC-2026-0445')

  // ── Actions (recommendations), a mix of assignees and statuses ──
  const act = (
    e: ActivityEntry | undefined,
    seq: number,
    title: string,
    assignedTo: Action['assignedTo'],
    status: Action['status'],
    targetDate: string | undefined,
    description: string,
    createdByRole: Action['createdByRole'],
    createdBy: string
  ) => {
    if (!e) return
    const assignedToName = assignedTo === 'Vendor' ? vendorByPart.get(e.partNo) : undefined
    const log: Action['history'] = [{ at: '2026-10-09T10:00:00Z', by: createdBy, byRole: createdByRole, action: 'Raised', comment: description }]
    if (status === 'In progress') log.push({ at: '2026-10-11T10:00:00Z', by: assignedToName ?? assignedTo, byRole: assignedTo, action: 'In progress' })
    if (status === 'Done') {
      log.push({ at: '2026-10-11T10:00:00Z', by: assignedToName ?? assignedTo, byRole: assignedTo, action: 'In progress' })
      log.push({ at: '2026-10-13T10:00:00Z', by: assignedToName ?? assignedTo, byRole: assignedTo, action: 'Marked done' })
    }
    const a: Action = {
      id: `act-sample-${seq}`,
      title,
      description,
      assignedTo,
      assignedToName,
      targetDate,
      status,
      createdBy,
      createdByRole,
      createdAt: '2026-10-09T10:00:00Z',
      completedAt: status === 'Done' ? '2026-10-13T10:00:00Z' : undefined,
      history: log
    }
    e.actions = [...(e.actions ?? []), a]
  }

  // Open action on the vendor, overdue — PIC sees it as overdue, vendor sees it as theirs.
  act(find('31100-M74LD0', 'pp-1'), 1, 'Submit revised PPAP dimensional report', 'Vendor', 'Open', '2026-10-12', 'Dimensions on cols 4–6 missing from the last upload.', 'PIC', 'Rahul Verma')
  // In progress on the vendor, future date.
  act(find('71811-M82P00', 'pp-2'), 2, 'Re-run weld destructive test on 3 coupons', 'Vendor', 'In progress', '2026-10-26', 'Previous coupons failed shear; repeat with corrected fixture.', 'PIC', 'Anita Desai')
  // Open action assigned to the PIC themselves (follow-up).
  act(find('35520-M68P00', 'pp-3'), 3, 'Schedule joint audit with SIC', 'PIC', 'Open', '2026-10-24', 'Align on SOP readiness before the next milestone.', 'SIC', 'SIC')
  // Done action — history/register.
  act(find('84701-M55R10', 'pp-1'), 4, 'Update control plan with new Ra limit', 'Vendor', 'Done', '2026-10-13', 'Reflect the approved deviation in the control plan.', 'PIC', 'Suresh Nair')
  // Open action assigned to SIC — SIC "needs attention".
  act(find('95100-M82P10', 'pp-2'), 5, 'Approve ECN transfer of trim history', 'SIC', 'Open', '2026-10-23', 'Review and approve the pending history transfer.', 'PIC', 'Anita Desai')
  // Client, Dec 18: the other vendors' actions — open and overdue, in progress, done, on the PIC and on the SIC.
  const pa = (v: number, k: number) => DEMO_PARTS.find((x) => x.partNo === otherPart(v, k))?.pic ?? 'Rahul Verma'
  act(has(otherPart(0, 4), 'pp-1'), 6, 'Share porosity X-ray report for 5 castings', 'Vendor', 'Done', '2026-10-15', 'Evidence for the approved porosity deviation.', 'PIC', pa(0, 4))
  act(has(otherPart(1, 4), 'pp-2'), 7, 'Replace thread rolling dies', 'Vendor', 'Open', '2026-10-20', 'Root cause of the pitch NG; new dies before the next lot.', 'PIC', pa(1, 4))
  act(has(otherPart(1, 5), 'pp-1'), 8, 'Salt-spray retest after re-plating', 'Vendor', 'In progress', '2027-01-10', 'Re-plate the PP lot and repeat the 240 h test.', 'PIC', pa(1, 5))
  act(has(otherPart(2, 4), 'pp-3'), 9, 'Visit Crest for the tool correction trial', 'PIC', 'Open', '2027-01-08', 'Witness the first-off after the tool correction.', 'SIC', 'SIC')
  act(has(otherPart(3, 4), 'pp-6'), 10, 'Decide on the widened spring load band', 'SIC', 'In progress', '2027-01-05', 'Function test passed; confirm with design.', 'PIC', pa(3, 4))
  act(has(otherPart(2, 0), 'pp-1'), 11, 'Update drawing revision in IBOM', 'Vendor', 'Open', '2026-11-30', 'IBOM still shows revision B.', 'PIC', pa(2, 0))

  // ── NG (no-go) rounds on the NG-tracked activity (pp-11) ──
  const ngEntry = find('31100-M74LD0', 'pp-11') ?? find('71811-M82P00', 'pp-11')
  if (ngEntry) {
    const openRound: NgRound = {
      round: 1,
      reason: 'Leak test failed at joint 2 — resubmit after rework.',
      by: 'PIC',
      byName: picByPart.get(ngEntry.partNo) ?? 'Rahul Verma',
      at: '2026-10-12T10:00:00Z',
      targetDate: '2026-10-22'
    }
    ngEntry.ngRounds = [...(ngEntry.ngRounds ?? []), openRound]
  }
  // Client, Dec 18: NG rounds on other vendors' parts too (one open, one resolved then open again).
  const ng3 = has(otherPart(2, 4), 'pp-11')
  if (ng3) ng3.ngRounds = [{ round: 1, reason: 'Flash on the parting line beyond 0.2 mm — rework and resubmit.', by: 'PIC', byName: picByPart.get(ng3.partNo) ?? 'Anita Desai', at: '2026-10-11T10:00:00Z', targetDate: '2026-10-21' }]
  const ng4 = has(otherPart(3, 4), 'pp-11')
  if (ng4) ng4.ngRounds = [
    { round: 1, reason: 'Free length out of tolerance.', by: 'PIC', byName: picByPart.get(ng4.partNo) ?? 'Suresh Nair', at: '2026-10-07T10:00:00Z', targetDate: '2026-10-12', resolvedAt: '2026-10-12T10:00:00Z' },
    { round: 2, reason: 'Load at working height still low — resubmit.', by: 'PIC', byName: picByPart.get(ng4.partNo) ?? 'Suresh Nair', at: '2026-10-12T10:00:00Z', targetDate: '2026-10-24' }
  ]
  const ngEntry2 = find('35520-M68P00', 'pp-11')
  if (ngEntry2 && ngEntry2 !== ngEntry) {
    ngEntry2.ngRounds = [
      { round: 1, reason: 'Crimp height out of spec.', by: 'PIC', byName: picByPart.get(ngEntry2.partNo) ?? 'Suresh Nair', at: '2026-10-08T10:00:00Z', targetDate: '2026-10-14', resolvedAt: '2026-10-13T10:00:00Z' },
      { round: 2, reason: 'Pull-out force still below minimum — resubmit.', by: 'PIC', byName: picByPart.get(ngEntry2.partNo) ?? 'Suresh Nair', at: '2026-10-13T10:00:00Z', targetDate: '2026-10-25' }
    ]
  }

  // ── Delay reasons: one awaiting PIC review, one accepted, one sent back ──
  const delayReasons: DelayReason[] = []
  const delay = (
    partNo: string,
    activityId: string,
    seq: number,
    category: string,
    status: DelayReason['status'],
    plannedEnd: string,
    remark: string,
    revisedDate: string,
    decisionComment?: string
  ) => {
    const e = find(partNo, activityId)
    if (!e) return
    delayReasons.push({
      id: `delay-sample-${seq}`,
      entryId: e.id,
      rowId: e.templateRowId,
      partNo,
      activityId: e.activityId,
      category,
      remark,
      revisedDate,
      by: vendorByPart.get(partNo) ?? 'Vendor',
      byRole: 'Vendor',
      at: '2026-10-13T08:00:00Z',
      plannedEnd,
      status,
      decidedBy: status === 'Accepted' || status === 'SentBack' ? (picByPart.get(partNo) ?? 'PIC') : undefined,
      decidedAt: status === 'Accepted' || status === 'SentBack' ? '2026-10-14T09:00:00Z' : undefined,
      decisionComment
    })
  }
  delay('31100-M74LD0', 'pp-2', 1, 'Material shortage', 'Submitted', '2026-10-10', 'Resin lot delayed at port; expedited shipment booked.', '2026-10-24')
  delay('71811-M82P00', 'pp-3', 2, 'Tooling rework', 'Accepted', '2026-10-09', 'Mould cavity polishing took longer than planned.', '2026-10-20')
  delay('84701-M55R10', 'pp-4', 3, 'Manpower', 'Accepted', '2026-10-08', 'Shift shortage over the festival week.', '2026-10-18')
  // Client, Dec 18: the other vendors' delay reasons — waiting for the PIC, accepted, sent back.
  const delayIf = (v: number, k: number, activityId: string, ...rest: [number, string, DelayReason['status'], string, string, string, string?]) => { if (has(otherPart(v, k), activityId)) delay(otherPart(v, k), activityId, ...rest) }
  delayIf(1, 4, 'pp-1', 4, 'Material shortage', 'Submitted', '2026-10-06', 'Wire rod delivery slipped two weeks at the mill.', '2026-10-27')
  delayIf(1, 5, 'pp-2', 5, 'Tooling rework', 'SentBack', '2026-10-07', 'Die re-cut after first trial.', '2026-10-30', 'Give the tool maker\'s committed date, not an estimate.')
  delayIf(2, 4, 'pp-1', 6, 'Design change', 'Accepted', '2026-10-05', 'Rib added after the ECN; drawing re-released.', '2026-10-22')
  delayIf(3, 4, 'pp-2', 7, 'Manpower', 'Submitted', '2026-10-08', 'Spec meeting engineer on leave; rescheduled.', '2026-10-25')
  delayIf(0, 4, 'pp-4', 8, 'Sub-supplier delay', 'Accepted', '2026-10-09', 'Tier-2 list from the foundry came late.', '2026-10-19')

  return delayReasons
}

// ── Process audit examples (client, Dec 2): 20 parts, all with the PIC (PIC data entry), each at a different step ──
type Obs = Record<string, any>
const obs = (n: number, text: string, step: 'new' | 'sent' | 'approved' | 'rejected', extra: Obs = {}): Obs => {
  const base: Obs = { point_no: n, raised_by: 'PIC', observation: text }
  const plan = { action_plan: PA_PLANS[(n + text.length) % PA_PLANS.length], target_date: extra.target_date ?? '2026-11-10' }
  const sentLog = { at: '2026-10-14T10:00:00Z', by: 'Vendor', action: 'Sent' }
  if (step === 'new') return { ...base, ...extra }
  if (step === 'sent') return { ...base, ...plan, _stage: 0, _log: [sentLog], ...extra }
  if (step === 'rejected') return { ...base, ...plan, _stage: -1, pic_remark: 'Target date too late for MPP: bring it forward.', _note: { by: 'PIC', text: 'Target date too late for MPP: bring it forward.' }, _log: [sentLog, { at: '2026-10-16T09:00:00Z', by: 'PIC', action: 'Reject', text: 'Target date too late for MPP: bring it forward.', to: 'Vendor' }], ...extra }
  return { ...base, ...plan, _stage: 1, pic_decision: 'Accept', _log: [sentLog, { at: '2026-10-16T09:00:00Z', by: 'PIC', action: 'Accept' }], ...extra }
}
/** The vendor's action marked closed, submitted at `at` (its Closure Date). */
const closedAt = (at: string): Obs => ({ action_status: 'Closed', closure_remarks: 'Action implemented and verified at the station; evidence shared.', closure_date: at, _sent: ['action_status', 'closure_remarks'] })
/** … and the PIC approved that closure (the observation is addressed). */
const closureOk = (at: string): Obs => ({ ...closedAt(at), _stage: 2, _outcome: 'Accepted', pic_closure_decision: 'Accept' })
const PA_PLANS = ['Poka-yoke sensor added at the station', 'WIS updated and displayed at the station', 'Operator retrained; skill matrix updated', 'Gauge calibration plan put in place', 'Red bin and NG tag rule implemented', 'First-off / last-off check added to the shift start']
const PA_OBS = ['No poka-yoke for missing clip', 'WIS not displayed at the station', 'Operator not trained on the new fixture', 'Gauge calibration overdue', 'NG parts not segregated in a red bin', 'No first-off approval record']
interface PaSample { values: Obs; note: string }
const PROCESS_AUDIT_SAMPLES: PaSample[] = [
  // Not started yet (the audit is to be planned).
  { values: {}, note: 'not started' },
  { values: {}, note: 'not started' },
  { values: {}, note: 'not started' },
  // Planned, not done yet.
  { values: { audit_planned_date: '2026-10-20' }, note: 'planned' },
  { values: { audit_planned_date: '2026-10-22' }, note: 'planned' },
  { values: { audit_planned_date: '2026-10-28' }, note: 'planned' },
  // Done, status still to be given.
  { values: { audit_planned_date: '2026-10-08', audit_actual_date: '2026-10-09' }, note: 'done, status to give' },
  { values: { audit_planned_date: '2026-10-10', audit_actual_date: '2026-10-12' }, note: 'done, status to give' },
  // OK: the PIC closes it (no vendor).
  { values: { audit_planned_date: '2026-10-05', audit_actual_date: '2026-10-06', audit_status: 'OK' }, note: 'OK, ready to close' },
  { values: { audit_planned_date: '2026-10-07', audit_actual_date: '2026-10-07', audit_status: 'OK' }, note: 'OK, ready to close' },
  // NG, observations still to be written.
  { values: { audit_planned_date: '2026-10-09', audit_actual_date: '2026-10-10', audit_status: 'NG' }, note: 'NG, observations to add' },
  // NG, observations with the vendor (plan and date owed).
  { values: { audit_planned_date: '2026-10-06', audit_actual_date: '2026-10-08', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[0], 'new'), obs(2, PA_OBS[1], 'new')] }, note: 'NG, awaiting the vendor\'s plans' },
  { values: { audit_planned_date: '2026-10-07', audit_actual_date: '2026-10-08', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[2], 'new')] }, note: 'NG, awaiting the vendor\'s plan' },
  // NG, plans waiting for the PIC's decision.
  { values: { audit_planned_date: '2026-10-05', audit_actual_date: '2026-10-06', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[3], 'sent'), obs(2, PA_OBS[4], 'sent'), obs(3, PA_OBS[5], 'sent')] }, note: 'NG, 3 plans to decide' },
  { values: { audit_planned_date: '2026-10-04', audit_actual_date: '2026-10-05', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[0], 'sent', closedAt('2026-10-15T11:20')), obs(2, PA_OBS[2], 'approved')] }, note: 'NG, 1 plan to decide (its action already closed)' },
  // NG, one plan rejected: back with the vendor; the other approved.
  { values: { audit_planned_date: '2026-10-03', audit_actual_date: '2026-10-04', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[1], 'rejected', { target_date: '2026-11-28' }), obs(2, PA_OBS[3], 'approved')] }, note: 'NG, a plan rejected' },
  // NG, plans approved; actions being closed by the vendor.
  { values: { audit_planned_date: '2026-10-02', audit_actual_date: '2026-10-03', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[4], 'approved', closureOk('2026-10-28T15:05')), obs(2, PA_OBS[5], 'approved', closedAt('2026-11-02T11:15'))] }, note: 'NG, 1 closure approved, 1 to approve' },
  { values: { audit_planned_date: '2026-10-01', audit_actual_date: '2026-10-02', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[2], 'approved'), obs(2, PA_OBS[0], 'approved'), obs(3, PA_OBS[1], 'approved')] }, note: 'NG, plans approved, actions open' },
  // NG, every observation addressed: the PIC closes it.
  { values: { audit_planned_date: '2026-09-29', audit_actual_date: '2026-09-30', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[3], 'approved', closureOk('2026-10-21T10:40')), obs(2, PA_OBS[4], 'approved', closureOk('2026-10-24T16:10'))] }, note: 'NG, all addressed, ready to close' },
  { values: { audit_planned_date: '2026-09-30', audit_actual_date: '2026-10-01', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[5], 'approved', closedAt('2026-10-19T09:30'))] }, note: 'NG, action closed, closure to approve' }
]
/** Writes the Process audit examples onto the 20 Process audit parts (all with the PIC: draft, or not started). */
function seedProcessAudit(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[], models: ModelRecord[]) {
  const def = actById.get('mpp-5')
  if (!def) return
  PA_PART_LIST.forEach(([partNo], i) => {
    const sample = PROCESS_AUDIT_SAMPLES[i]
    const part = parts.find((p) => p.partNo === partNo)
    const row = part && templateRows.find((r) => r.activityId === 'mpp-5' && r.section === part.section)
    if (!part || !row || !sample) return
    const id = makeEntryId(row.id, partNo)
    const at = entries.findIndex((e) => e.id === id)
    if (at >= 0) entries.splice(at, 1)
    if (Object.keys(sample.values).length === 0) return // not started: no entry
    const model = models.find((m) => m.name === part.model)
    const mrd = getMilestoneMrd(model, row.milestoneId) ?? '2026-11-10'
    const values = evaluateCalculatedFields(def, { applicability_part_wise: 'Y', ...structuredClone(sample.values) }, part, mrd)
    entries.push({
      id, templateRowId: row.id, activityId: 'mpp-5', partNo, values, validationState: 'Draft', currentStepIndex: 0, updatedAt: NOW, updatedBy: 'PIC',
      history: [{ timestamp: '2026-10-10T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Saved', comment: `Process audit: ${sample.note}.` }]
    })
  })
}

// ── OTOP status examples (Vendor submit): 10 parts, all with the vendor, each at a different step ────────────────────
// Dates follow each part's MPP MRD (m): the system target is m − 30; today is 15 Oct 2026 (no actual in the future).
type OtopSample = { values: (m: string) => Record<string, any>; state: 'Draft' | 'Sent back'; note: string; sentBack?: string }
const otopPlan = (m: string, end = -32) => ({ otop_planned_start_date: addDays(m, -55), otop_planned_end_date: addDays(m, end), otop_check: [{}] })
const vendorReason = (m: string, extra: Record<string, any> = {}) => ({ round: 1, point_no: 1, raised_by: 'Vendor', due_to_ecn: 'N', breakup: 'Tool Not Ready', nonotop_reason: ['Machine/Facility Delay'], detail: 'Die trial NG: dimension out on 2 points; rework of the die needed.', action_plan: 'Die correction and re-trial', revised_otop_date: addDays(m, -6), ...extra })
const OTOP_VENDOR_SAMPLES: OtopSample[] = [
  { values: () => ({}), state: 'Draft', note: 'not started: plan to give' },
  { values: () => ({}), state: 'Draft', note: 'not started: plan to give' },
  { values: (m) => otopPlan(m), state: 'Draft', note: 'plan given, not started yet' },
  { values: (m) => ({ ...otopPlan(m), otop_actual_start_date: addDays(m, -55) }), state: 'Draft', note: 'started, actual end to give' },
  { values: (m) => ({ ...otopPlan(m), otop_actual_start_date: addDays(m, -55), otop_actual_end_date: addDays(m, -33) }), state: 'Draft', note: 'done on plan, ready to submit' },
  // Done after its plan, still within the MRD: OTOP with a delay reason owed.
  { values: (m) => ({ ...otopPlan(m, -42), otop_actual_start_date: addDays(m, -54), otop_actual_end_date: addDays(m, -32), otop_delay_reason: [{}] }), state: 'Draft', note: 'done late (within MRD): delay reason to give' },
  // Plan beyond the MRD: Non-OTOP, the vendor gives the reasons.
  { values: (m) => otopPlan(m, 12), state: 'Draft', note: 'plan beyond MRD (Non-OTOP): reasons to give' },
  { values: (m) => ({ ...otopPlan(m, 12), non_otop_reasons: [vendorReason(m)] }), state: 'Draft', note: 'Non-OTOP reason with plan, to send to MSIL' },
  // The PIC raised a reason: the vendor owes its plan and revised OTOP date.
  { values: (m) => ({ ...otopPlan(m, 12), non_otop_reasons: [{ round: 1, point_no: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Process Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'Cycle time 48 s against 40 s target at the welding station.' }] }), state: 'Sent back', note: 'PIC raised a Non-OTOP reason: plan to give', sentBack: 'Non-OTOP: give the action plan and revised OTOP date for the reason raised by MSIL.' },
  // The PIC rejected the vendor's plan: back to the vendor with the PIC's remark.
  { values: (m) => ({ ...otopPlan(m, 12), non_otop_reasons: [vendorReason(m, { revised_otop_date: addDays(m, 4), pic_remark: 'Revised date is after the MRD: bring it within MPP MRD.', _stage: -1, _note: { by: 'PIC', text: 'Revised date is after the MRD: bring it within MPP MRD.' }, _log: [{ at: '2026-10-10T10:00:00Z', by: 'Vendor', action: 'Sent' }, { at: '2026-10-12T09:30:00Z', by: 'PIC', action: 'Reject', text: 'Revised date is after the MRD: bring it within MPP MRD.', to: 'Vendor' }] })] }), state: 'Sent back', note: 'Non-OTOP plan rejected by MSIL: revise it', sentBack: 'Revised date is after the MRD: bring it within MPP MRD.' }
]
/** Writes the OTOP examples onto the 10 OTOP parts (all with the vendor: draft, or sent back). */
function seedOtopVendor(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[], models: ModelRecord[]) {
  const def = actById.get('mpp-1')
  if (!def) return
  OTOP_PART_LIST.forEach(([partNo], i) => {
    const sample = OTOP_VENDOR_SAMPLES[i]
    const part = parts.find((p) => p.partNo === partNo)
    const row = part && templateRows.find((r) => r.activityId === 'mpp-1' && r.section === part.section)
    if (!part || !row || !sample) return
    const id = makeEntryId(row.id, partNo)
    const at = entries.findIndex((e) => e.id === id)
    if (at >= 0) entries.splice(at, 1)
    const model = models.find((m) => m.name === part.model)
    const mrd = getMilestoneMrd(model, row.milestoneId) ?? '2026-11-05'
    const raw = sample.values(mrd)
    if (Object.keys(raw).length === 0) return // not started: no entry
    const values = evaluateCalculatedFields(def, structuredClone(raw), part, mrd)
    const history: ActivityEntry['history'] = [{ timestamp: '2026-10-09T10:00:00Z', persona: 'Vendor', actorName: part.vendorName, action: 'Saved', comment: `OTOP: ${sample.note}.` }]
    if (sample.state === 'Sent back') {
      history.unshift({ timestamp: '2026-10-08T10:00:00Z', persona: 'Vendor', actorName: part.vendorName, action: 'Submitted' })
      history.push({ timestamp: '2026-10-12T09:30:00Z', persona: 'PIC', actorName: part.pic, action: 'Sent back', comment: sample.sentBack })
    }
    entries.push({ id, templateRowId: row.id, activityId: 'mpp-1', partNo, values, validationState: sample.state, currentStepIndex: 0, updatedAt: NOW, updatedBy: sample.state === 'Sent back' ? 'PIC' : 'Vendor', history })
  })
}

/** Writes the OTOP showcase cases (otopShowcaseCases) onto the showcase parts, dated from the app's today. */
function seedOtopShowcase(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[], models: ModelRecord[],
  activityId = 'mpp-1', list = OTOP_SHOWCASE_LIST, build = otopShowcaseCases) {
  const def = actById.get(activityId)
  if (!def) return
  const first = parts.find((p) => p.partNo === list[0][0])
  const model = models.find((m) => m.name === first?.model)
  const firstRow = first && templateRows.find((r) => r.activityId === activityId && r.section === first.section)
  const mrd = (firstRow && getMilestoneMrd(model, firstRow.milestoneId)) ?? '2027-02-15'
  const cases = build(def, first, mrd, APP_TODAY)
  const at = (days: number, hh: string) => `${addDays(APP_TODAY, days)}T${hh}:00Z`
  list.forEach(([partNo], i) => {
    const c = cases[i]
    const part = parts.find((p) => p.partNo === partNo)
    // The row the screens use for this part (an activity with sub-types has one per technical category).
    const row = part && (getFilteredData(entries, [def], [part], templateRows, models, { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }, activityId)[0]?.row
      ?? templateRows.find((r) => r.activityId === activityId && r.section === part.section))
    if (!part || !row || !c) return
    const id = makeEntryId(row.id, partNo)
    for (let k = entries.length - 1; k >= 0; k--) if (entries[k].partNo === partNo && entries[k].activityId === activityId) entries.splice(k, 1)
    if (c.state === 'None') return // not started: no entry
    const values = evaluateCalculatedFields(def, structuredClone(c.values), part, getMilestoneMrd(models.find((m) => m.name === part.model), row.subType ? subTypeMrdKey(row.milestoneId, row.subType) : row.milestoneId) ?? mrd, APP_TODAY)
    const history: ActivityEntry['history'] = [{ timestamp: at(-2, '10:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Saved', comment: `Showcase ${c.title}. Next: ${c.next}` }]
    if (c.state !== 'Draft') history.push({ timestamp: at(-1, '10:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Submitted' })
    if (c.state === 'Sent back') history.push({ timestamp: at(0, '09:00'), persona: 'PIC', actorName: part.pic, action: 'Sent back', comment: c.sentBack })
    entries.push({ id, templateRowId: row.id, activityId, partNo, values, validationState: c.state, currentStepIndex: c.state === 'Submitted' ? 1 : 0, updatedAt: at(0, '09:00'), updatedBy: c.state === 'Sent back' ? 'PIC' : 'Vendor', history })
  })
}

// ── SOR Adherence showcase: the PP SOR closed, the SOR Adherence at one step per part ────────────────────────────────
function seedSoraShowcase(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[], models: ModelRecord[]) {
  const ppDef = actById.get('pp-3')
  const def = actById.get('mpp-12')
  if (!ppDef || !def) return
  for (const c of SORA_SHOWCASE) {
    const part = parts.find((p) => p.partNo === c.partNo)
    if (!part) continue
    const model = models.find((m) => m.name === part.model)
    const rowOf = (activityId: string) => templateRows.find((r) => r.activityId === activityId && r.section === part.section)
    const ppRow = rowOf('pp-3')
    const row = rowOf('mpp-12')
    if (!ppRow || !row) continue
    for (let k = entries.length - 1; k >= 0; k--) if (entries[k].partNo === c.partNo && (entries[k].activityId === 'pp-3' || entries[k].activityId === 'mpp-12')) entries.splice(k, 1)
    const ppMrd = getMilestoneMrd(model, ppRow.milestoneId) ?? '2027-01-20'
    const mrd = getMilestoneMrd(model, row.milestoneId) ?? '2027-02-15'
    const ppAt = (d: number, hh: string) => `${addDays(ppMrd, d)}T${hh}:00Z`
    // PP SOR: submitted by the vendor, every disagreed point accepted by PIC, SIC and DPM, approved.
    entries.push({
      id: makeEntryId(ppRow.id, c.partNo), templateRowId: ppRow.id, activityId: 'pp-3', partNo: c.partNo,
      values: evaluateCalculatedFields(ppDef, soraPpSorValues(c, ppMrd), part, ppMrd), validationState: 'Approved',
      currentStepIndex: Math.max(0, ppDef.flow.steps.length - 1), updatedAt: ppAt(-60, '12:00'), updatedBy: 'DPM',
      history: [
        { timestamp: ppAt(-70, '10:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Submitted' },
        { timestamp: ppAt(-66, '11:30'), persona: 'PIC', actorName: part.pic, action: 'Approved', comment: 'Every disagreed point accepted with a classification.' }
      ]
    })
    // SOR Adherence at this example's step.
    const at = (d: number, hh: string) => `${addDays(APP_TODAY, d)}T${hh}:00Z`
    const values = evaluateCalculatedFields(def, soraValues(c, mrd), part, mrd)
    const history: ActivityEntry['history'] = []
    if (c.state !== 'Draft' || c.fill.agreedUnder) history.push({ timestamp: at(-4, '10:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Saved', comment: `SOR Adherence: ${c.note}.` })
    if (c.state !== 'Draft') history.push({ timestamp: at(-3, '11:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Submitted' })
    if (c.state === 'Sent back') history.push({ timestamp: at(-1, '16:30'), persona: 'PIC', actorName: part.pic, action: 'Sent back', comment: c.sentBack })
    if (c.state === 'Approved') history.push({ timestamp: at(-1, '15:00'), persona: 'PIC', actorName: part.pic, action: 'Approved', comment: 'Classification at MPP given for every disagreed point.' })
    entries.push({
      id: makeEntryId(row.id, c.partNo), templateRowId: row.id, activityId: 'mpp-12', partNo: c.partNo, values, validationState: c.state,
      currentStepIndex: c.state === 'Submitted' || c.state === 'Approved' ? 1 : 0,
      updatedAt: history.length ? history[history.length - 1].timestamp : at(-5, '09:00'),
      updatedBy: c.state === 'Sent back' || c.state === 'Approved' ? 'PIC' : 'Vendor', history
    })
  }
}

/** SOR confirmation (PP SOR) examples: one part per step of its point review, built by the review steps themselves. */
function seedSorConfShowcase(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[]) {
  const def = actById.get('pp-3')
  if (!def) return
  const at = (d: number, hh: string) => `${addDays(APP_TODAY, d)}T${hh}:00Z`
  for (const c of SOR_CONF_SHOWCASE) {
    const part = parts.find((p) => p.partNo === c.partNo)
    const row = part && templateRows.find((r) => r.activityId === 'pp-3' && r.section === part.section)
    if (!part || !row) continue
    for (let k = entries.length - 1; k >= 0; k--) if (entries[k].partNo === c.partNo && entries[k].activityId === 'pp-3') entries.splice(k, 1)
    if (c.step === 'empty') continue // not started: no entry
    const { values, state } = sorConfEntry(def, c, APP_TODAY)
    const history: ActivityEntry['history'] = [{ timestamp: at(-7, '10:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Saved', comment: `SOR confirmation: ${c.note}.` }]
    if (state !== 'Draft') history.push({ timestamp: at(-6, '10:00'), persona: 'Vendor', actorName: part.vendorName, action: 'Submitted' })
    // A point sent back to the vendor: the form's history says who sent it and why (the banner shows it).
    const back = (values.disagreed_points ?? []).find((r: any) => r?._note && (r._stage ?? -1) < 0)
    if (state === 'Sent back' && back) history.push({ timestamp: at(-2, '16:00'), persona: back._note.by, actorName: back._note.by === 'PIC' ? part.pic : back._note.by, action: 'Sent back', comment: `Point ${back._sl}: ${back._note.text}` })
    entries.push({
      id: makeEntryId(row.id, c.partNo), templateRowId: row.id, activityId: 'pp-3', partNo: c.partNo, values, validationState: state,
      currentStepIndex: state === 'Submitted' ? 1 : 0, updatedAt: history[history.length - 1].timestamp, updatedBy: 'Vendor', history
    })
  }
}

// ── Stage parts: PPVT and Process audit, from their hand-written examples ────────────────────────────────────────────
/** The PPVT examples by step: with the vendor, with the PIC, with the SIC, closed. */
const ppvtByStep = (): PpvtSample[][] => [
  PPVT_DEMO_SAMPLES.filter((x) => x.state === 'Draft' || x.state === 'Sent back'),
  PPVT_DEMO_SAMPLES.filter((x) => x.state === 'Submitted' && (x.step ?? 1) === 1),
  PPVT_DEMO_SAMPLES.filter((x) => x.state === 'Submitted' && x.step === 2),
  PPVT_DEMO_SAMPLES.filter((x) => x.state === 'Approved')
]
/** Process audit examples closed by the PIC: OK, or NG with every plan and closure approved. */
const PA_CLOSED: Obs[] = [
  { audit_planned_date: '2026-09-25', audit_actual_date: '2026-09-26', audit_status: 'OK' },
  { audit_planned_date: '2026-09-22', audit_actual_date: '2026-09-23', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[0], 'approved', closureOk('2026-10-08T10:15'))] },
  { audit_planned_date: '2026-09-20', audit_actual_date: '2026-09-21', audit_status: 'NG', ng_observations: [obs(1, PA_OBS[1], 'approved', closureOk('2026-10-06T12:00')), obs(2, PA_OBS[3], 'approved', closureOk('2026-10-09T16:30'))] }
]
function seedStageCustom(entries: ActivityEntry[], parts: PartRecord[], actById: Map<string, ActivityDefinition>, templateRows: TemplateRow[], models: ModelRecord[]) {
  // PPVT: 10 per step (vendor, PIC, SIC, closed), each a copy of an example of that step under the stage part's number.
  const steps = ppvtByStep()
  const ppvt: PpvtSample[] = []
  for (const [no, k] of STAGE_INDEX) {
    const list = steps[k % 4]
    if (list.length) ppvt.push({ ...list[Math.floor(k / 4) % list.length], partNo: no })
  }
  // One call with every PPVT example: seedPpvt resets the PPVT entries of parts not in its list.
  seedPpvt(entries, parts, actById, templateRows, models, 'sop-15d', [...PPVT_DEMO_SAMPLES, ...ppvt])
  // Process audit: half with the PIC at different steps (data entry, observations with the vendor, closures to
  // approve), half closed by the PIC.
  const def = actById.get('mpp-5')
  if (!def) return
  const open = PROCESS_AUDIT_SAMPLES.filter((x) => Object.keys(x.values).length > 0)
  for (const [partNo, k] of STAGE_INDEX) {
    const part = parts.find((p) => p.partNo === partNo)
    const row = part && templateRows.find((r) => r.activityId === 'mpp-5' && r.section === part.section)
    if (!part || !row) continue
    const closed = k % 2 === 1
    const raw = closed ? PA_CLOSED[Math.floor(k / 2) % PA_CLOSED.length] : open[Math.floor(k / 2) % open.length].values
    const mrd = getMilestoneMrd(models.find((m) => m.name === part.model), row.milestoneId) ?? '2026-11-10'
    const values = evaluateCalculatedFields(def, { applicability_part_wise: 'Y', ...structuredClone(raw) }, part, mrd)
    const id = makeEntryId(row.id, partNo)
    const at = entries.findIndex((e) => e.id === id)
    if (at >= 0) entries.splice(at, 1)
    entries.push({
      id, templateRowId: row.id, activityId: 'mpp-5', partNo, values, validationState: closed ? 'Approved' : 'Draft', currentStepIndex: 0, updatedAt: NOW, updatedBy: 'PIC',
      history: closed
        ? [{ timestamp: '2026-10-10T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Approved', comment: 'Closed by the PIC' }]
        : [{ timestamp: '2026-10-10T10:00:00Z', persona: 'PIC', actorName: part.pic, action: 'Saved' }]
    })
  }
}
