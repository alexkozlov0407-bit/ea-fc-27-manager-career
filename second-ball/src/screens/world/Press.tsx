import { Modal } from '../../ui/kit';
import { nav } from '../../store/game';
export function Press() { return <Modal title="Press" onClose={nav().close}>{null}</Modal>; }
