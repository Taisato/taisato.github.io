import {SURROUNDINGS_OPTIONS} from '../config.js';
import {createOpenGround,createPracticeGround,createPineGround,createOutpostGround,createTerraceGrounds,createGrandstand} from './practice-ground.js';
import {createFenceFabric} from './pine-fence.js';

// Shared by the worker and the synchronous fallback.
export function buildGroundStage(field,stage){
  if(stage===0)return createOpenGround(field);
  if(stage===1)return createPracticeGround(field);
  if(stage===2||stage===3){
    const fence=field.stadiumFence??=createFenceFabric(field);
    return stage===2?createOutpostGround(field,fence):createPineGround(field,fence);
  }
  if(stage>=4&&stage<=6){
    const [ground]=createTerraceGrounds(field,[SURROUNDINGS_OPTIONS[stage]],field.terraceVerge);
    field.terraceVerge??=ground.clone(false);
    return ground;
  }
  return createGrandstand(field,stage);
}
