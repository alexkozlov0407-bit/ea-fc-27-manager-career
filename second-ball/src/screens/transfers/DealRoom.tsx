import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function DealRoom({ id }: { id: number }) { return <Modal title="DealRoom" onClose={nav().close}>{null}</Modal>; }
