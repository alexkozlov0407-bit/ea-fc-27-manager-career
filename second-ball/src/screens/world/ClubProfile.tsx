import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function ClubProfile({ id }: { id: number }) { return <Modal title="ClubProfile" onClose={nav().close}>{null}</Modal>; }
