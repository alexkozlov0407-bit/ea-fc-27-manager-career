import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function MatchReport({ fixtureId }: { fixtureId: number }) { return <Modal title="MatchReport" onClose={nav().close}>{null}</Modal>; }
