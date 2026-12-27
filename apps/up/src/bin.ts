import { main } from './main';

const FIRST_OF_OURS = 2;

void main(process.argv.slice(FIRST_OF_OURS)).then((code) => { process.exit(code); });
