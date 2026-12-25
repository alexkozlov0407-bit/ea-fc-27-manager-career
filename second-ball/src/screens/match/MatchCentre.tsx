import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function MatchCentre({ fixtureId }: { fixtureId: number }) { return <Modal title="MatchCentre" onClose={nav().close}>{null}</Modal>; }
