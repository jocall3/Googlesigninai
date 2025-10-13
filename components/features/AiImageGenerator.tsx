import React, { useState, useCallback, useRef, useEffect } from 'react';
import { generateImage, generateImageFromImageAndText } from '../../services/aiService.ts';
import { fileToBase64, blobToDataURL } from '../../services/fileUtils.ts';
import { ImageGeneratorIcon, SparklesIcon, ArrowDownTrayIcon, XMarkIcon } from '../icons.tsx';
import { LoadingSpinner } from '../shared/index.tsx';

const surprisePrompts = [
    'A majestic lion wearing a crown, painted in the style of Van Gogh.',
    'A futuristic cityscape on another planet with two moons in the sky.',
    'A cozy, magical library inside a giant tree.',
    'A surreal image of a ship sailing on a sea of clouds.',
    'An astronaut riding a space-themed bicycle on the moon.',
    'A robot barista serving coffee in a bustling, neon-lit Tokyo street.',
    'A medieval knight riding a dinosaur through a misty forest.',
    'A fantastical underwater city made of glowing coral and glass domes.',
    'An ancient Egyptian pyramid powered by advanced alien technology.',
    'A hyperrealistic close-up of a dewdrop reflecting a tiny landscape.',
    'A whimsical tea party with forest animals in an enchanted garden.',
    'A serene mountain landscape with a hidden waterfall and a rainbow.',
    'A futuristic vehicle that can transform into a flying drone.',
    'A mystical creature emerging from a vibrant aurora borealis.',
    'A detailed illustration of a clockwork dragon soaring over a steampunk metropolis.',
    'A peaceful zen garden on the surface of Mars, with floating rock formations.',
    'A cyberpunk ninja standing atop a skyscraper overlooking a rainy city.',
    'An astronaut tending to a garden of bioluminescent plants in space.',
    'A digital painting of a phoenix rising from the ashes of a collapsing star.',
    'A quaint, old-fashioned diner bustling with anthropomorphic animals.',
];

interface UploadedImage {
    base64: string;
    dataUrl: string;
    mimeType: string;
}

interface ResolutionOption {
    label: string;
    value: string;
}

interface StylePresetOption {
    label: string;
    value: string;
    description: string;
}

export const AiImageGenerator: React.FC = () => {
    const [prompt, setPrompt] = useState<string>('A photorealistic image of a futuristic city at sunset, with flying cars.');
    const [uploadedImage, setUploadedImage] = useState<UploadedImage | null>(null);
    const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [negativePrompt, setNegativePrompt] = useState<string>('');
    const [seed, setSeed] = useState<string>('');
    const [guidanceScale, setGuidanceScale] = useState<number>(7.5);
    const [steps, setSteps] = useState<number>(30);
    const [numberOfImages, setNumberOfImages] = useState<number>(1);
    const [resolution, setResolution] = useState<string>('512x512');
    const [aspectRatio, setAspectRatio] = useState<string>('1:1');
    const [stylePreset, setStylePreset] = useState<string>('photorealistic');
    const [upscaleFactor, setUpscaleFactor] = useState<string>('none');
    const [variantCount, setVariantCount] = useState<number>(0);
    const [batchMode, setBatchMode] = useState<boolean>(false);
    const [scheduledGenerations, setScheduledGenerations] = useState<any[]>([]);
    const [generationHistory, setGenerationHistory] = useState<any[]>([]);
    const [favoritePrompts, setFavoritePrompts] = useState<string[]>([]);
    const [currentPanel, setCurrentPanel] = useState<'generator' | 'history' | 'settings' | 'gallery'>('generator');
    const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('dark');
    const [activeTab, setActiveTab] = useState<string>('standard');
    const [imageEnhancementSettings, setImageEnhancementSettings] = useState<any>({});
    const [aiModelConfig, setAiModelConfig] = useState<any>({});
    const [userPreferences, setUserPreferences] = useState<any>({});
    const [selectedHistoryItem, setSelectedHistoryItem] = useState<any>(null);
    const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);
    const [lastGeneratedImageMetadata, setLastGeneratedImageMetadata] = useState<any>(null);
    const [isProUser, setIsProUser] = useState<boolean>(true);
    const [subscriptionStatus, setSubscriptionStatus] = useState<string>('active');
    const [creditBalance, setCreditBalance] = useState<number>(100);
    const [apiStatus, setApiStatus] = useState<string>('online');
    const [notificationMessage, setNotificationMessage] = useState<string>('');
    const [showNotification, setShowNotification] = useState<boolean>(false);
    const [isSharingModalOpen, setIsSharingModalOpen] = useState<boolean>(false);
    const [shareLink, setShareLink] = useState<string>('');
    const [galleryImages, setGalleryImages] = useState<any[]>([]);
    const [selectedGalleryImage, setSelectedGalleryImage] = useState<any>(null);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [filterOptions, setFilterOptions] = useState<any>({});
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [itemsPerPage, setItemsPerPage] = useState<number>(10);
    const [sortOrder, setSortOrder] = useState<string>('newest');
    const [imageEditorSettings, setImageEditorSettings] = useState<any>({});
    const [isEditingImage, setIsEditingImage] = useState<boolean>(false);
    const [editedImageUrl, setEditedImageUrl] = useState<string | null>(null);
    const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState<boolean>(false);
    const [feedbackText, setFeedbackText] = useState<string>('');
    const [selectedRating, setSelectedRating] = useState<number>(0);
    const [recentPrompts, setRecentPrompts] = useState<string[]>([]);
    const [currentPromptCategory, setCurrentPromptCategory] = useState<string>('all');
    const [availablePromptCategories, setAvailablePromptCategories] = useState<string[]>(['all', 'fantasy', 'sci-fi', 'nature', 'abstract', 'animals', 'architecture', 'vehicles', 'food', 'abstract', 'minimalist', 'vibrant', 'dark_fantasy', 'cyberpunk', 'steampunk', 'anime', 'cartoon', 'pixel_art', 'concept_art', 'realistic', 'impressionist', 'surreal', 'geometric', 'low_poly', 'high_detail', 'cinematic', 'hdr', 'sketch', 'watercolor', 'oil_painting', 'digital_painting', 'photo_manipulation', 'vector_art', 'line_art', 'graffiti', 'sculpture', 'mixed_media', 'collage', 'stained_glass', 'mosaic', 'typography', 'calligraphy', 'ink_drawing', 'charcoal_sketch', 'pastel_drawing', 'airbrush', 'glitch_art', 'voxel_art', 'fluid_art', 'generative_art', 'fractal_art', 'data_visualization', 'mandala', 'pattern', 'texture', 'background', 'wallpaper', 'icon', 'logo', 'banner', 'poster', 'flyer', 'brochure', 'book_cover', 'album_art', 'tshirt_design', 'packaging_design', 'web_design', 'ui_ux_design', 'game_asset', '3d_render', 'vfx', 'animation_frame', 'storyboard', 'character_design', 'environment_design', 'prop_design', 'creature_design', 'robot_design', 'vehicle_design', 'weapon_design', 'armor_design', 'jewelry_design', 'fashion_design', 'product_design', 'interior_design', 'exterior_design', 'landscape_design', 'garden_design', 'city_planning', 'map_design', 'blueprint', 'technical_drawing', 'diagram', 'infographic', 'chart', 'graph', 'data_flow', 'workflow', 'organizational_chart', 'gantt_chart', 'mind_map', 'flowchart', 'wireframe', 'mockup', 'prototype', 'sketch_notes', 'visual_notes', 'doodle', 'scribble', 'abstract_expressionism', 'cubism', 'futurism', 'expressionism', 'symbolism', 'art_nouveau', 'art_deco', 'bauhaus', 'constructivism', 'de_stijl', 'suprematism', 'pop_art', 'minimal_art', 'conceptual_art', 'performance_art', 'land_art', 'street_art', 'body_art', 'installation_art', 'video_art', 'sound_art', 'light_art', 'new_media_art', 'virtual_reality_art', 'augmented_reality_art', 'ai_art', 'generative_ai', 'neural_style_transfer', 'diffusion_model', 'gan_art', 'deep_dream', 'computer_vision_art', 'algorithmic_art', 'parametric_design', 'procedural_generation', 'simulation_art', 'interactive_art', 'kinetic_art', 'op_art', 'retrofuturism', 'vaporwave', 'synthwave', 'solarpunk', 'biopunk', 'dieselpunk', 'atompunk', 'transhumanism', 'post_apocalyptic', 'utopian', 'dystopian', 'fantasy_art', 'sci_fi_art', 'horror_art', 'mythology_art', 'religious_art', 'historical_art', 'portraiture', 'landscape_painting', 'still_life', 'genre_painting', 'animal_painting', 'botanical_illustration', 'medical_illustration', 'technical_illustration', 'architectural_illustration', 'fashion_illustration', 'comic_art', 'manga_art', 'graphic_novel_art', 'childrens_book_illustration', 'editorial_illustration', 'advertising_illustration', 'packaging_illustration', 'story_illustration', 'concept_design', 'industrial_design', 'automotive_design', 'aerospace_design', 'marine_design', 'furniture_design', 'lighting_design', 'textile_design', 'pattern_design', 'jewelry_design', 'wearable_tech_design', 'virtual_fashion', 'digital_textile', 'surface_design', 'tattoo_design', 'cosplay_design', 'prop_replica_design', 'costume_design', 'set_design', 'exhibition_design', 'retail_design', 'hospitality_design', 'residential_design', 'commercial_design', 'urban_design', 'sustainable_design', 'green_design', 'circular_design', 'bio_design', 'smart_city_design', 'infrastructure_design', 'transportation_design', 'public_space_design', 'environmental_art', 'land_sculpture', 'eco_art', 'recycled_art', 'upcycled_art', 'found_object_art', 'assemblage', 'diorama', '