import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function SeasonEnd() { return <Modal title="SeasonEnd" onClose={nav().close}>{null}</Modal>; }
