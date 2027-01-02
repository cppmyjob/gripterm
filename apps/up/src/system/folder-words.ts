/** What stands above the window in which the person chooses a folder. */
export const folderFor = (isForAFile: boolean): string => (isForAFile ? 'Folder for the file' : 'Folder for the new terminal');
/** And what they can do when that window does not open. */
export const insteadOfIt = (isForAFile: boolean): string => (isForAFile ? 'Copy it instead.' : 'Write the folder here instead.');
