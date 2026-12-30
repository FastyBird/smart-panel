export type Domain = 'lights' | 'climate' | 'covers' | 'media' | 'sensors' | 'energy' | 'cameras' | 'security';

export type DomainIconProps = {
	domain: Domain;
	size?: number;
};
