/** Not the second press of a double click: what the first one has done may have put another button under the mouse. A key makes a click that counts as none. */
export const isFirst = ({ detail }: MouseEvent): boolean => detail < 2;
