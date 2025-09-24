//  *************************************************** Set default tag ***************************************************
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'install') return;
  const { tags = [] } = await chrome.storage.sync.get({ tags: [] });
  if (tags.length) return; // user already has settings

  const defaults = [
    { id: 'dotnet', name: '.NET', keywords: ['C#', '.NET', 'dotnet'] },
    { id: 'java', name: 'Java', keywords: ['Java'] },
    { id: 'sql', name: 'SQL', keywords: ['SQL', 'SQL Server'] },
    { id: 'javascript', name: 'Javascript', keywords: ['Javascript'] },
    { id: 'oracle', name: 'Oracle', keywords: ['Oracle'] },
    { id: 'rust_go', name: 'Rust-Go', keywords: ['Rust', 'Go', 'Golang'] },
    { id: 'typescript', name: 'TypeScript', keywords: ['TypeScript'] },
    { id: 'cplusplus', name: 'C++', keywords: ['C++'] },
    { id: 'python', name: 'Python', keywords: ['Python'] },
    { id: 'angular', name: 'Angular', keywords: ['Angular'] },
    { id: 'react', name: 'React', keywords: ['React'] },
    { id: 'swift', name: 'Swift', keywords: ['Swift'] },
    { id: 'php', name: 'PHP', keywords: ['PHP'] },
    { id: 'ruby_rails', name: 'Ruby-Rails', keywords: ['Ruby', 'Rails'] },
    { id: 'c', name: 'C', keywords: ['Objective C', 'Objective-c', 'ObjectiveC'] },
    { id: 'perl', name: 'Perl', keywords: ['Perl'] },
    { id: 'visual_basic', name: 'Visual-Basic', keywords: ['Visual Basic', 'VisualBasic'] },
    { id: 'Nodejs', name: 'Node.js', keywords: ['Node.js'] }

  ];
  await chrome.storage.sync.set({ tags: defaults });
});
// ************************************************* End of Set default tag *************************************************
