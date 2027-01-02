/** The same small checks for a file on the disk. */
export * as shape from './shape';
export { type AwaitedView, type BoardLetter, type CardView, type LaneView, type SpentView, type WishView, type WorkflowView, boardLetter } from './board';
export { type DoneView, doneIn } from './done';
export type { Errand } from './errands';
export type { Commit, Commits, History, ServerBranch } from './history';
export { type ChangedFile, type CommittedFile, type Draft, type EarlierView, type Entry, type Listed, type Mark, type Named, type Picture, type Question, type RecentFile, type Subject, type TextFile, type Told, type WorkFolder, isDraft } from './questions';
export { type RemarkedFile, isRemarkedFile } from './remarks';
export { type TaskView, taskOn } from './task';
export { type GivenAway, IN_SMALL, type ThemeView, type ThemesLetter, themesLetter } from './themes';
export { SCROLLBACK, type AgentView, type DeskLetter, type FolderChoice, type LeavingView, type Link, type PageLetter, type ProgramLetter, type Reading, type ReasonView, type ScreenPart, type Size, type SystemName, type TerminalView, type VisitedView, type Version, type WordsView, deskLetter, isSettings, readPageLetter, readProgramLetter, writeLetter } from './letters';
