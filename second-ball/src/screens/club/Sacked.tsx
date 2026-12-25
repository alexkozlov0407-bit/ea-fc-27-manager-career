import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function Sacked() { return <Modal title="Sacked" onClose={nav().close}>{null}</Modal>; }
