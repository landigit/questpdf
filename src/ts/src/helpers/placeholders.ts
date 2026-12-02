const LOREM_WORDS = [
    'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit',
    'sed', 'do', 'eiusmod', 'tempor', 'incididunt', 'ut', 'labore', 'et', 'dolore',
    'magna', 'aliqua', 'enim', 'ad', 'minim', 'veniam', 'quis', 'nostrud',
    'exercitation', 'ullamco', 'laboris', 'nisi', 'aliquip', 'ex', 'ea', 'commodo',
    'consequat', 'duis', 'aute', 'irure', 'in', 'reprehenderit', 'voluptate',
    'velit', 'esse', 'cillum', 'fugiat', 'nulla', 'pariatur',
];

export const Placeholders = {
    loremIpsum(wordCount = 40): string {
        const result: string[] = [];
        for (let i = 0; i < wordCount; i++) {
            result.push(LOREM_WORDS[i % LOREM_WORDS.length]);
        }
        const text = result.join(' ');
        return text.charAt(0).toUpperCase() + text.slice(1) + '.';
    },

    sentence(wordCount = 10): string {
        return this.loremIpsum(wordCount);
    },

    label(): string {
        return 'Sample Label';
    },

    email(): string {
        return 'billing@example.com';
    },

    phoneNumber(): string {
        return '+1 (555) 014-8920';
    },
} as const;
