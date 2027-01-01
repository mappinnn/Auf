import { isGan251Device } from '../vendor/gan/gan-cube-definitions';
import { GIIKER_CTRL_SERVICE, GIIKER_DATA_SERVICE, GiikerDriver } from '../vendor/smartcube/giiker';
import { GOCUBE_SERVICE, GoCubeDriver } from '../vendor/smartcube/gocube';
import { MOYU_MHC_SERVICE, MoyuMhcDriver } from '../vendor/smartcube/moyu-mhc';
import { MOYU32_SERVICE, Moyu32Driver } from '../vendor/smartcube/moyu32';
import { QIYI_SERVICE, QiYiDriver } from '../vendor/smartcube/qiyi';
import type { SmartCubeDriver, SmartCubeLink } from '../vendor/smartcube/types';

/** Cubes that are not from GAN. GAN's own way to connect is in connect.ts. */
export interface Brand {
  /** How the names of its cubes start. */
  names: string[];
  /** The same, for names that other things nearby may have, too. A Sony speaker is called MHC, for example. */
  unclearNames?: string[];
  /** The first one tells the turns. */
  services: string[];
  /** Whether the messages can only be read with the address of the cube. */
  needsAddress?: boolean;
  /** More than 20 bytes. Android cuts them off unless it is told before. */
  hasLongMessages?: boolean;
  createDriver(link: SmartCubeLink, name: string, address: string): SmartCubeDriver;
}

const GAN_NAMES = ['GAN', 'gan', 'MG', 'AiCube'];

export const BRANDS: Brand[] = [
  {
    names: ['WCU_'],
    unclearNames: ['^S'],
    services: [MOYU32_SERVICE],
    needsAddress: true,
    createDriver: (link, _, address) => new Moyu32Driver(link, address),
  },
  {
    names: [],
    unclearNames: ['MHC'],
    services: [MOYU_MHC_SERVICE],
    createDriver: (link) => new MoyuMhcDriver(link),
  },
  {
    names: ['QY-QYSC', 'XMD-TornadoV4-i'],
    services: [QIYI_SERVICE],
    needsAddress: true,
    hasLongMessages: true,
    createDriver: (link, _, address) => new QiYiDriver(link, address),
  },
  {
    names: ['GoCube', 'Rubiks'],
    services: [GOCUBE_SERVICE],
    hasLongMessages: true,
    createDriver: (link, name) => new GoCubeDriver(link, name),
  },
  {
    names: ['Mi Smart Magic Cube'],
    unclearNames: ['Gi', 'Hi-'],
    services: [GIIKER_DATA_SERVICE, GIIKER_CTRL_SERVICE],
    createDriver: (link) => new GiikerDriver(link),
  },
];

/** How the names of all cubes start that Auf can use. `CubeLink.kt` in the Android app has the same list. */
export const NAMES = [...GAN_NAMES, ...BRANDS.flatMap(({ names, unclearNames = [] }) => [...names, ...unclearNames])];

const startsWith = (name: string, starts: string[] = []) => starts.some((start) => name.startsWith(start));

/** Null for a cube from GAN. */
export const brandOf = (name: string): Brand | null =>
  BRANDS.find(({ names, unclearNames }) => startsWith(name, names) || startsWith(name, unclearNames)) ?? null;

/** Whether nothing but a cube has such a name. */
export const isClearName = (name: string): boolean => !startsWith(name, brandOf(name)?.unclearNames);

export const is2x2 = (name: string): boolean => isGan251Device(name) || name.startsWith('WCU_MY2');
