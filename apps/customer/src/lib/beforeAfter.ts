/**
 * The before and after jobs for the website's portfolio slider. Only Petals' own work goes here:
 * each pair must show the SAME spot, first as it was, then after the clean. Put the files in
 * assets/images/before-after/ and add one line per job, for example:
 *   { title: "Sofa area", titleEs: "Sala", before: require("../../assets/images/before-after/sofa-before.jpg"), after: require("../../assets/images/before-after/sofa-after.jpg") },
 * While the list is empty, the section is not shown.
 */
export type BeforeAfterJob = { title: string; titleEs: string; before: number; after: number };

export const beforeAfterJobs: BeforeAfterJob[] = [];

/**
 * Before and after pairs that rotate in the hero after the main photo. These are AI-made, NOT Petals
 * jobs, so the site footer says some pictures are illustrations. Add a line for each new pair; when real photos of a
 * job replace them, drop that footer line (components/Landing.tsx) once no illustrations remain.
 */
export const heroExamples: BeforeAfterJob[] = [
  { title: "Office", titleEs: "Oficina", before: require("../../assets/images/before-after/office-illustration-before.jpg"), after: require("../../assets/images/before-after/office-illustration-after.jpg") },
  { title: "Home", titleEs: "Hogar", before: require("../../assets/images/before-after/home-illustration-before.jpg"), after: require("../../assets/images/before-after/home-after.jpg") },
];
