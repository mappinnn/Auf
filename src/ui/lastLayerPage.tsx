import { changeSettings, settings } from '../data/store';
import { formatTime } from '../timer/stats';
import { RECENT } from '../train/insights';
import { cleanTimes, layersOfKind } from './layers';
import { trainLayers } from './drill';
import { Figures, Hero, HowItWorks } from './pageParts';
import { Choice } from './parts';
import { LayerChart } from './sessionReport';
import { SetupMenu } from './setupMenu';
import { LayerPicture } from './trainPictures';

const SHOWN = 200;

/** OLL and PLL in one go. */
export function LastLayerPage() {
  const { layer: kind } = settings.value;
  const list = layersOfKind(kind);
  const { best, lately, count: clean } = cleanTimes(list);
  return (
    <main class="page">
      <Hero
        text="Solve one case after the other until the cube is done, as in a real solve."
        picture={<LayerPicture />}
        start={
          <button type="button" class="primary big" onClick={() => trainLayers(kind)}>
            Train last layers
          </button>
        }
      >
        <Choice label="Algorithms" value={kind} options={[['two', '2-look'], ['full', 'Full']]} onChange={(value) => changeSettings({ layer: value })} />
        <SetupMenu hasAngle={false} />
      </Hero>
      {list.length > 0 && (
        <>
          <section class="panel">
            <Figures
              list={[
                { name: 'Best', value: formatTime(best) },
                { name: 'Lately', value: formatTime(lately), note: clean > 1 ? `mean of ${Math.min(RECENT, clean)}` : undefined },
                { name: 'Solved', value: list.length, note: `${clean} from memory` },
              ]}
            />
          </section>
          <LayerChart layers={list.slice(-SHOWN)} />
        </>
      )}
      <HowItWorks>
        <p>
          You get a last layer on your cube or on the screen and solve it. The clock runs from the first turn until the cube is solved. A last layer counts for your best time if
          every case was solved from memory.
        </p>
        <p>2-look has four short looks with 16 algorithms. Full has two looks with 78 algorithms.</p>
      </HowItWorks>
    </main>
  );
}
