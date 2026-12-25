import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function PlayerProfile({ id }: { id: number }) { return <Modal title="PlayerProfile" onClose={nav().close}>{null}</Modal>; }
