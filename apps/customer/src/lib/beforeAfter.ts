/**
 * The before and after jobs for the website's portfolio slider. Only Petals' own work goes here:
 * each pair must show the SAME spot, first as it was, then after the clean. Put the files in
 * assets/images/before-after/ and add one line per job, for example:
 *   { title: "Sofa area", titleEs: "Sala", before: require("../../assets/images/before-after/sofa-before.jpg"), after: require("../../assets/images/before-after/sofa-after.jpg") },
 * While the list is empty, the section is not shown.
 */
export type BeforeAfterJob = { title: string; titleEs: string; before: number; after: number };

export const beforeAfterJobs: BeforeAfterJob[] = [];
